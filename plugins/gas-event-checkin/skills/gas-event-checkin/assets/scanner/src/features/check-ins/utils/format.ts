/**
 * 表示の整形。API の日時は UTC の ISO 8601 文字列で、表示するときだけ JST に変える。
 */

const jstTime = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
})

const jstDateParts = new Intl.DateTimeFormat('ja-JP', {
    timeZone: 'Asia/Tokyo',
    month: 'numeric',
    day: 'numeric',
})

/** 時刻（JST の HH:MM。例: 12:45） */
export const formatJstTime = (iso: string): string => jstTime.format(new Date(iso))

/** 日付と時刻（JST の M/D HH:MM。例: 12/15 09:00） */
export const formatJstDateTime = (iso: string): string => {
    const date = new Date(iso)
    return `${jstDateParts.format(date)} ${jstTime.format(date)}`
}

/** 金額（円。例: ¥8,000） */
export const formatYen = (amount: number): string => `¥${amount.toLocaleString('ja-JP')}`
