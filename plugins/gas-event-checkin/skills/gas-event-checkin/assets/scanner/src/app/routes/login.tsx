import { Navigate, useNavigate } from 'react-router'

import { isLoggedIn, useLogin } from '../../features/auth/api/login'
import { LoginScreen } from '../../features/auth/components/LoginScreen'
import { loginErrorMessage } from '../../features/auth/utils/login-error-message'

/** ログイン（スタッフのパスコード）。見た目は LoginScreen */
export const LoginRoute = () => {
    const navigate = useNavigate()
    const login = useLogin()

    // ログイン済み（パスコードを覚えている）ならスキャンへ
    if (isLoggedIn() && !login.isPending) {
        return <Navigate to="/" replace />
    }

    return (
        <LoginScreen
            onSubmit={(passcode) =>
                login.mutate(passcode, { onSuccess: () => navigate('/', { replace: true }) })
            }
            isSubmitting={login.isPending || login.isSuccess}
            errorMessage={login.isError ? loginErrorMessage(login.error) : undefined}
        />
    )
}
