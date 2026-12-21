import { useMutation, useQueryClient } from '@tanstack/react-query'

import { callGas } from '../../../lib/api/fetcher'
import { clearPasscode, getPasscode, savePasscode } from '../../../lib/api/passcode'

/** ログイン済みか（この端末にパスコードを覚えているか）。正しいかは API を呼んだときに GAS が確かめる */
export const isLoggedIn = (): boolean => getPasscode() !== ''

/**
 * スタッフのパスコードでログインする（GAS の verify で確かめてから、この端末に覚える）。
 * GAS はセッションを持たないので、以後の API の呼び出しのたびにパスコードを送る
 */
export const useLogin = () =>
    useMutation({
        mutationFn: async (passcode: string): Promise<void> => {
            await callGas('verify', {}, passcode)
            savePasscode(passcode)
        },
    })

/** ログアウト。覚えたパスコードと、キャッシュした参加者情報（検索結果など）を消す */
export const useLogout = () => {
    const queryClient = useQueryClient()
    return () => {
        clearPasscode()
        queryClient.clear()
    }
}
