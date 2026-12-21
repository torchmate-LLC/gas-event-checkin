/** 同じ値の連続検出を無視する時間 */
export const DUPLICATE_SCAN_WINDOW_MS = 3000

/**
 * 直近に送った値を覚えておき、windowMs 以内の同じ値を弾くフィルタを作る（二重送信の防止）。
 * accept が true を返したら送ってよい（そのとき送った値と時刻を覚える）。
 * restart はスキャンを再開したときに呼び、直前の値を再開した時刻から windowMs の間弾く
 * （結果の表示中も参加者が QR をかざし続けていることがあるため）。
 * forget は直前の値を忘れる（送信に失敗したときに、すぐ読み直せるようにする）。
 */
export const createRecentValueFilter = (
    windowMs: number = DUPLICATE_SCAN_WINDOW_MS,
    now: () => number = Date.now,
) => {
    let last: { value: string; at: number } | null = null
    return {
        accept: (value: string): boolean => {
            const at = now()
            if (last && last.value === value && at - last.at < windowMs) {
                return false
            }
            last = { value, at }
            return true
        },
        forget: (): void => {
            last = null
        },
        restart: (): void => {
            if (last) {
                last = { value: last.value, at: now() }
            }
        },
    }
}
