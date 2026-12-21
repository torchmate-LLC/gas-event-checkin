import { describe, expect, it } from 'vitest'

import { createRecentValueFilter } from './recent-value-filter'

describe('createRecentValueFilter', () => {
    it('3 秒以内の同じ値は弾き、3 秒を過ぎたら・別の値なら通す', () => {
        let now = 0
        const filter = createRecentValueFilter(3000, () => now)

        expect(filter.accept('CHK1:a')).toBe(true)
        now = 2999
        expect(filter.accept('CHK1:a')).toBe(false)
        expect(filter.accept('CHK1:b')).toBe(true)
        now = 3500
        expect(filter.accept('CHK1:a')).toBe(true)
        now = 3600
        expect(filter.accept('CHK1:a')).toBe(false)
    })

    it('forget の後は、同じ値をすぐ通す', () => {
        let now = 0
        const filter = createRecentValueFilter(3000, () => now)

        expect(filter.accept('CHK1:a')).toBe(true)
        filter.forget()
        now = 100
        expect(filter.accept('CHK1:a')).toBe(true)
    })

    it('restart の後は、再開した時刻から 3 秒の間、直前の値を弾く', () => {
        let now = 0
        const filter = createRecentValueFilter(3000, () => now)

        filter.restart() // まだ値が無ければ何もしない
        expect(filter.accept('CHK1:a')).toBe(true)
        now = 3300
        filter.restart()
        now = 6200
        expect(filter.accept('CHK1:a')).toBe(false)
        expect(filter.accept('CHK1:b')).toBe(true)
        now = 9300
        expect(filter.accept('CHK1:a')).toBe(true)
    })
})
