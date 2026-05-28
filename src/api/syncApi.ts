import type { AccountingEntry, EntryCategory } from '../types/accounting'

export interface SyncPayload {
  entries: AccountingEntry[]
  categories: EntryCategory[]
}

export interface SyncResult {
  entries: AccountingEntry[]
  categories: EntryCategory[]
  syncedAt: string
}

export const syncApi = {
  async push(_payload: SyncPayload): Promise<void> {
    return undefined
  },
  async pull(): Promise<SyncResult | null> {
    return null
  },
}
