import { requestJson } from './accountApi'
import type { AccountingEntry, CurrencyOption, EntryCategory, VoucherFile } from '../types/accounting'

export interface SyncPayload {
  entries: AccountingEntry[]
  categories: EntryCategory[]
  currencies: CurrencyOption[]
  clientSyncedAt?: string
}

export interface SyncResult {
  entries: AccountingEntry[]
  categories: EntryCategory[]
  currencies: CurrencyOption[]
  vouchers?: VoucherFile[]
  syncedAt: string
}

export const syncApi = {
  async push(token: string, payload: SyncPayload): Promise<string> {
    const response = await requestJson<{ ok: boolean; syncedAt: string }>('/api/sync/push', {
      method: 'POST',
      token,
      body: JSON.stringify(payload),
    })
    return response.syncedAt
  },

  pull(token: string, since?: string): Promise<SyncResult> {
    const search = since ? `?since=${encodeURIComponent(since)}` : ''
    return requestJson<SyncResult>(`/api/sync/pull${search}`, { token })
  },
}
