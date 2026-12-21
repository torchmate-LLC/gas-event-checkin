/**
 * スタッフのパスコード。この端末の localStorage に覚え、API を呼ぶたびに送る（GAS はセッションを持たないため）。
 * 保存できない端末（プライベートブラウズなど）では、画面を開いている間だけメモリに覚える。
 */
const STORAGE_KEY = 'gas-checkin:passcode'

let memory = ''

export const getPasscode = (): string => {
    try {
        return localStorage.getItem(STORAGE_KEY) ?? memory
    } catch {
        return memory
    }
}

export const savePasscode = (value: string): void => {
    memory = value
    try {
        localStorage.setItem(STORAGE_KEY, value)
    } catch {
        // 保存できない端末では、メモリにだけ覚える
    }
}

export const clearPasscode = (): void => {
    memory = ''
    try {
        localStorage.removeItem(STORAGE_KEY)
    } catch {
        // 何もしない
    }
}
