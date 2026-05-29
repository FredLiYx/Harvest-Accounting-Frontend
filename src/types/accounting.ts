export type EntryKind = 'income' | 'expense'

export type PeriodKind = 'day' | 'week' | 'month' | 'quarter' | 'year'

export type CurrencyCode = string

export type EntryId = string

export interface AccountUser {
  id: string
  email?: string
  displayName: string
  createdAt: string
  updatedAt?: string
  voucherDirectoryName?: string
  voucherDirectoryHandle?: unknown
}

export interface EntryCategory {
  id: string
  userId?: string | null
  name: string
  kind: EntryKind
  isDefault: boolean
  createdAt: string
  updatedAt?: string
  deletedAt?: string | null
}

export interface CurrencyOption {
  code: CurrencyCode
  userId?: string | null
  name: string
  symbol: string
  isDefault: boolean
  createdAt: string
  updatedAt?: string
  deletedAt?: string | null
}

export interface VoucherImage {
  id: string
  name: string
  type: string
  dataUrl?: string | null
  url?: string
  localUrl?: string
}

export interface VoucherFile {
  id: string
  userId?: string
  entryId?: string
  fileName: string
  mimeType: string
  sizeBytes: number
  downloadUrl?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string | null
}

export interface LocalVoucherFile {
  id: string
  entryId: string
  userEmail: string
  fileName: string
  storedName?: string
  mimeType: string
  sizeBytes: number
  fileHandle?: unknown
  localPath?: string
  directoryPath?: string
  updatedAt: string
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
  deletedAt?: string | null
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
