import type { PeriodKind, PeriodRange } from '../types/accounting'

const pad = (value: number) => String(value).padStart(2, '0')

export const toDateInputValue = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate())

export const endOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)

export const getPeriodRange = (period: PeriodKind, anchor = new Date()): PeriodRange => {
  const date = startOfDay(anchor)

  if (period === 'day') {
    return { start: date, end: endOfDay(date) }
  }

  if (period === 'week') {
    const day = date.getDay() || 7
    const start = new Date(date)
    start.setDate(date.getDate() - day + 1)
    const end = endOfDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6))
    return { start, end }
  }

  if (period === 'month') {
    const start = new Date(date.getFullYear(), date.getMonth(), 1)
    const end = endOfDay(new Date(date.getFullYear(), date.getMonth() + 1, 0))
    return { start, end }
  }

  if (period === 'quarter') {
    const quarterStartMonth = Math.floor(date.getMonth() / 3) * 3
    const start = new Date(date.getFullYear(), quarterStartMonth, 1)
    const end = endOfDay(new Date(date.getFullYear(), quarterStartMonth + 3, 0))
    return { start, end }
  }

  const start = new Date(date.getFullYear(), 0, 1)
  const end = endOfDay(new Date(date.getFullYear(), 11, 31))
  return { start, end }
}

export const shiftPeriod = (period: PeriodKind, anchor: Date, offset: number) => {
  const date = new Date(anchor)

  if (period === 'day') {
    date.setDate(date.getDate() + offset)
  } else if (period === 'week') {
    date.setDate(date.getDate() + offset * 7)
  } else if (period === 'month') {
    date.setMonth(date.getMonth() + offset)
  } else if (period === 'quarter') {
    date.setMonth(date.getMonth() + offset * 3)
  } else {
    date.setFullYear(date.getFullYear() + offset)
  }

  return date
}

export const formatPeriodLabel = (period: PeriodKind, range: PeriodRange) => {
  const year = range.start.getFullYear()
  const month = range.start.getMonth() + 1

  if (period === 'day') {
    return `${month}/${range.start.getDate()}`
  }

  if (period === 'week') {
    return `${month}/${range.start.getDate()}-${range.end.getMonth() + 1}/${range.end.getDate()}`
  }

  if (period === 'month') {
    return `${year}-${pad(month)}`
  }

  if (period === 'quarter') {
    return `${year} Q${Math.floor(range.start.getMonth() / 3) + 1}`
  }

  return `${year}`
}

export const isWithinRange = (isoDate: string, range: PeriodRange) => {
  const time = new Date(isoDate).getTime()
  return time >= range.start.getTime() && time <= range.end.getTime()
}

export const parseDateInputRange = (from: string, to: string): PeriodRange => {
  const start = startOfDay(from ? new Date(`${from}T00:00:00`) : new Date())
  const end = endOfDay(to ? new Date(`${to}T00:00:00`) : start)

  if (start.getTime() > end.getTime()) {
    return { start: startOfDay(end), end: endOfDay(start) }
  }

  return { start, end }
}

export const enumeratePeriodRanges = (
  period: PeriodKind,
  visibleRange: PeriodRange,
  limit = 48,
) => {
  const ranges: PeriodRange[] = []
  let cursor = getPeriodRange(period, visibleRange.start)

  while (cursor.start.getTime() <= visibleRange.end.getTime() && ranges.length < limit) {
    ranges.push({
      start: cursor.start < visibleRange.start ? visibleRange.start : cursor.start,
      end: cursor.end > visibleRange.end ? visibleRange.end : cursor.end,
    })
    cursor = getPeriodRange(period, shiftPeriod(period, cursor.start, 1))
  }

  return ranges
}
