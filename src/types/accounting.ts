export type EntryKind = 'income' | 'expense'

export type PeriodKind = 'day' | 'week' | 'month' | 'quarter' | 'year'

export type CurrencyCode = string

export type EntryId = string

export interface AccountUser {
  id: string
  displayName: string
  createdAt: string
}

export interface EntryCategory {
  id: string
  name: string
  kind: EntryKind
  isDefault: boolean
  createdAt: string
}

export interface CurrencyOption {
  code: CurrencyCode
  name: string
  symbol: string
  isDefault: boolean
  createdAt: string
}

export interface VoucherImage {
  id: string
  name: string
  type: string
  dataUrl: string
}

export interface AccountingEntry {
  id: EntryId
  userId: string
  kind: EntryKind
  categoryId: string
  amount: number
  currency: CurrencyCode
  occurredAt: string
  note: string
  voucher?: VoucherImage
  createdAt: string
  updatedAt: string
}

export interface EntryDraft {
  id?: EntryId
  kind: EntryKind
  categoryId: string
  amount: number
  currency: CurrencyCode
  occurredAt: string
  note: string
  voucher?: VoucherImage
}

export interface EntryFilters {
  kind: 'all' | EntryKind
  categoryId: 'all' | string
  keyword: string
  from: string
  to: string
}

export interface PeriodRange {
  start: Date
  end: Date
}

export interface SummaryTotals {
  income: number
  expense: number
  net: number
}

export interface CategoryShare {
  categoryId: string
  categoryName: string
  kind: EntryKind
  amount: number
  percent: number
}

export interface PeriodSummary extends SummaryTotals {
  label: string
  start: string
  end: string
}
