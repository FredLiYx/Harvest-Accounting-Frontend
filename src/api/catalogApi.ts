import { requestJson } from './accountApi'
import type { CurrencyOption, EntryCategory, EntryKind } from '../types/accounting'

export const catalogApi = {
  async updateCategory(token: string, id: string, name: string, kind: EntryKind) {
    const response = await requestJson<{ category: EntryCategory }>(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ name, kind }),
    })
    return response.category
  },
  deleteCategory(token: string, id: string) {
    return requestJson<{ ok: boolean }>(`/api/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      token,
    })
  },
  async updateCurrency(token: string, code: string, name: string, symbol: string) {
    const response = await requestJson<{ currency: CurrencyOption }>(`/api/currencies/${encodeURIComponent(code)}`, {
      method: 'PUT',
      token,
      body: JSON.stringify({ name, symbol }),
    })
    return response.currency
  },
  deleteCurrency(token: string, code: string) {
    return requestJson<{ ok: boolean }>(`/api/currencies/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      token,
    })
  },
}
