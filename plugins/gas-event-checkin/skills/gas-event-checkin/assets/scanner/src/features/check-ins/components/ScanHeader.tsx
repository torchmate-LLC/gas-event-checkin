import type { CheckInStatsResponse } from '../../../lib/api/types'

export type ScanHeaderProps = {
    /** 受付状況。読み込み中・取得できないときは undefined */
    stats: CheckInStatsResponse | undefined
    /** イベント名 */
    eventName: string
    /** メニューを開く（受付状況をタップしたときも開き、プラン別の内訳を見せる） */
    onOpenMenu: () => void
}

/**
 * スキャン画面のヘッダ。「受付済み {参加済み数} / {有効申込数} 名」と進み具合のバー、イベント名、メニュー（≡）。
 */
export const ScanHeader = ({ stats, eventName, onOpenMenu }: ScanHeaderProps) => {
    const total = stats?.total
    const ratio = total && total.active > 0 ? Math.min(total.checkedIn / total.active, 1) : 0

    return (
        <header className="mx-4 mt-4 flex flex-col gap-3 rounded-3xl bg-card px-4 pt-4 pb-4.5 shadow-card">
            <div className="flex items-center gap-2.5">
                <button
                    type="button"
                    onClick={onOpenMenu}
                    aria-label={
                        total
                            ? `受付済み ${total.checkedIn} / ${total.active} 名。プラン別の内訳を見る`
                            : '受付状況を見る'
                    }
                    className="flex flex-1 flex-col items-start gap-0.5 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-fg"
                >
                    <span className="text-xs text-fg-subtle">受付済み</span>
                    <span className="text-[30px] leading-tight font-bold tracking-tight">
                        {total ? total.checkedIn : '–'}{' '}
                        <span className="text-sm font-medium tracking-normal text-fg-subtle">
                            / {total ? total.active : '–'} 名
                        </span>
                    </span>
                </button>
                <span className="max-w-[9em] truncate rounded-full bg-canvas px-3.5 py-2 text-[13px] font-bold">
                    {eventName}
                </span>
                <button
                    type="button"
                    onClick={onOpenMenu}
                    aria-label="メニュー"
                    className="flex size-11 flex-none items-center justify-center rounded-full bg-pill text-white hover:bg-pill-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg"
                >
                    <svg
                        aria-hidden="true"
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                    >
                        <path d="M4 7h16M4 12h16M4 17h16" />
                    </svg>
                </button>
            </div>
            <div
                role="progressbar"
                aria-label="受付の進み具合"
                aria-valuemin={0}
                aria-valuemax={total?.active ?? 0}
                aria-valuenow={total?.checkedIn ?? 0}
                className="h-2 overflow-hidden rounded-full bg-canvas"
            >
                <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${ratio * 100}%` }}
                />
            </div>
        </header>
    )
}
