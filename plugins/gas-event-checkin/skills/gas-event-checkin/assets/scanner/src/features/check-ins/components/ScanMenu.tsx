import { useState } from 'react'

import type { CheckInStatsResponse } from '../../../lib/api/types'
import { Sheet } from '../../../components/ui/Sheet'
import { cn } from '../../../utils/cn'
import { isSoundEnabled, setSoundEnabled } from '../utils/feedback'

export type ScanMenuProps = {
    /** イベント名 */
    eventName: string
    stats: CheckInStatsResponse | undefined
    /** ログアウト（覚えたパスコードを消す） */
    onLogout: () => void
    onClose: () => void
}

/**
 * スキャン画面のメニュー。受付状況の詳細（プラン別の内訳）、効果音の ON/OFF、ログアウト。
 */
export const ScanMenu = ({ eventName, stats, onLogout, onClose }: ScanMenuProps) => {
    const [soundOn, setSoundOn] = useState(isSoundEnabled)

    return (
        <Sheet title="メニュー" onClose={onClose}>
            <p className="text-sm text-ink-muted">{eventName}</p>
            <section aria-labelledby="scan-menu-stats" className="flex flex-col gap-2">
                <h3 id="scan-menu-stats" className="text-sm font-bold">
                    受付状況
                </h3>
                {stats ? (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs text-ink-muted">
                                <th scope="col" className="py-1 font-normal">
                                    プラン
                                </th>
                                <th scope="col" className="py-1 text-right font-normal">
                                    受付済み
                                </th>
                                <th scope="col" className="py-1 text-right font-normal">
                                    決済済み
                                </th>
                                <th scope="col" className="py-1 text-right font-normal">
                                    申込
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {stats.plans.map((plan) => (
                                <tr key={plan.planId} className="border-t border-line">
                                    <th scope="row" className="py-2 text-left font-normal">
                                        {plan.planName}
                                    </th>
                                    <td className="py-2 text-right">{plan.checkedIn}</td>
                                    <td className="py-2 text-right">{plan.paid}</td>
                                    <td className="py-2 text-right">{plan.active}</td>
                                </tr>
                            ))}
                            <tr className="border-t-2 border-line font-bold">
                                <th scope="row" className="py-2 text-left">
                                    合計
                                </th>
                                <td className="py-2 text-right">{stats.total.checkedIn}</td>
                                <td className="py-2 text-right">{stats.total.paid}</td>
                                <td className="py-2 text-right">{stats.total.active}</td>
                            </tr>
                        </tbody>
                    </table>
                ) : (
                    <p className="text-sm text-ink-muted">受付状況を取得できませんでした</p>
                )}
                <p className="text-xs text-ink-muted">
                    申込はキャンセルを除いた件数です。決済済みには無料のプランを含みます。
                </p>
            </section>
            <button
                type="button"
                role="switch"
                aria-checked={soundOn}
                onClick={() => {
                    setSoundEnabled(!soundOn)
                    setSoundOn(!soundOn)
                }}
                className="flex h-12 items-center justify-between rounded-2xl border border-card-line px-4 text-[15px] focus-visible:outline-2 focus-visible:outline-accent"
            >
                効果音
                <span
                    className={cn(
                        'rounded-full px-3 py-1 text-xs font-bold',
                        soundOn ? 'bg-accent text-white' : 'bg-gray-200 text-ink-muted',
                    )}
                >
                    {soundOn ? 'ON' : 'OFF'}
                </span>
            </button>
            <button
                type="button"
                onClick={onLogout}
                className="flex h-12 items-center justify-center rounded-full bg-pill text-[15px] font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
                ログアウト
            </button>
        </Sheet>
    )
}
