import { describe, expect, it } from 'vitest'

import { formatJstDateTime, formatJstTime, formatYen } from './format'

describe('format', () => {
    it('UTC の日時を JST で表示する', () => {
        expect(formatJstTime('2027-02-20T03:45:00.000Z')).toBe('12:45')
        expect(formatJstTime('2027-02-20T15:05:00.000Z')).toBe('00:05')
        expect(formatJstDateTime('2026-12-15T00:00:00.000Z')).toBe('12/15 09:00')
        // JST では翌日
        expect(formatJstDateTime('2026-12-14T16:30:00.000Z')).toBe('12/15 01:30')
    })

    it('金額を円で表示する', () => {
        expect(formatYen(8000)).toBe('¥8,000')
        expect(formatYen(30000)).toBe('¥30,000')
    })
})
