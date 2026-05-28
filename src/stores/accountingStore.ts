import { computed, reactive, readonly } from 'vue'
import { accountingDb, seedDefaults } from '../db/indexedDb'
import type {
  AccountingEntry,
  AccountUser,
  CurrencyCode,
  CurrencyOption,
  EntryCategory,
  EntryDraft,
  EntryFilters,
  EntryId,
  EntryKind,
  VoucherImage,
} from '../types/accounting'
import { toDateInputValue } from '../utils/datePeriods'

const createId = () => `${Date.now().toString(36)}-${crypto.randomUUID()}`

const state = reactive({
  initialized: false,
  loading: false,
  error: '',
  activeUserId: 'local-user',
  users: [] as AccountUser[],
  entries: [] as AccountingEntry[],
  categories: [] as EntryCategory[],
  currencies: [] as CurrencyOption[],
  filters: {
    kind: 'all',
    categoryId: 'all',
    keyword: '',
    from: '',
    to: '',
  } as EntryFilters,
  lastEntryDefaults: {
    kind: 'expense' as EntryKind,
    categoryId: '',
    currency: 'CNY' as CurrencyCode,
  },
})

const sortEntries = (entries: AccountingEntry[]) =>
  [...entries].sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())

export const useAccountingStore = () => {
  const initialize = async () => {
    if (state.initialized || state.loading) {
      return
    }

    state.loading = true
    state.error = ''
    try {
      await seedDefaults()
      const [entries, categories, currencies, users] = await Promise.all([
        accountingDb.getEntries(),
        accountingDb.getCategories(),
        accountingDb.getCurrencies(),
        accountingDb.getUsers(),
      ])
      state.entries = sortEntries(entries)
      state.categories = categories
      state.currencies = currencies
      state.users = users
      state.activeUserId = users[0]?.id ?? 'local-user'
      const lastEntry = sortEntries(entries)[0]
      if (lastEntry) {
        state.lastEntryDefaults = {
          kind: lastEntry.kind,
          categoryId: lastEntry.categoryId,
          currency: lastEntry.currency ?? 'CNY',
        }
      }
      state.initialized = true
    } catch (error) {
      state.error = error instanceof Error ? error.message : '初始化本地数据库失败'
    } finally {
      state.loading = false
    }
  }

  const saveEntry = async (draft: EntryDraft) => {
    const now = new Date().toISOString()
    const existing = draft.id ? state.entries.find((entry) => entry.id === draft.id) : undefined
    const entry: AccountingEntry = {
      id: draft.id ?? createId(),
      userId: state.activeUserId,
      kind: draft.kind,
      categoryId: draft.categoryId,
      amount: Number(draft.amount),
      currency: draft.currency,
      occurredAt: new Date(draft.occurredAt).toISOString(),
      note: draft.note.trim(),
      voucher: draft.voucher,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }

    await accountingDb.saveEntry(entry)
    state.lastEntryDefaults = {
      kind: entry.kind,
      categoryId: entry.categoryId,
      currency: entry.currency,
    }
    state.entries = sortEntries([
      ...state.entries.filter((item) => item.id !== entry.id),
      entry,
    ])
  }

  const deleteEntry = async (id: EntryId) => {
    await accountingDb.deleteEntry(id)
    state.entries = state.entries.filter((entry) => entry.id !== id)
  }

  const deleteEntries = async (ids: EntryId[]) => {
    await Promise.all(ids.map((id) => accountingDb.deleteEntry(id)))
    const idSet = new Set(ids)
    state.entries = state.entries.filter((entry) => !idSet.has(entry.id))
  }

  const addCategory = async (kind: EntryKind, name: string) => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      return
    }

    const category: EntryCategory = {
      id: `${kind}-${createId()}`,
      name: trimmedName,
      kind,
      isDefault: false,
      createdAt: new Date().toISOString(),
    }

    await accountingDb.saveCategory(category)
    state.categories = [...state.categories, category]
  }

  const addCurrency = async (code: string, name: string, symbol: string) => {
    const normalizedCode = code.trim().toUpperCase()
    const trimmedName = name.trim()
    const trimmedSymbol = symbol.trim()

    if (!normalizedCode || !trimmedName || !trimmedSymbol) {
      return
    }

    const currency: CurrencyOption = {
      code: normalizedCode,
      name: trimmedName,
      symbol: trimmedSymbol,
      isDefault: false,
      createdAt: new Date().toISOString(),
    }

    await accountingDb.saveCurrency(currency)
    state.currencies = [
      ...state.currencies.filter((item) => item.code !== currency.code),
      currency,
    ].sort((a, b) => a.code.localeCompare(b.code))
  }

  const filteredEntries = computed(() => {
    const keyword = state.filters.keyword.trim().toLowerCase()
    const from = state.filters.from ? new Date(state.filters.from).getTime() : null
    const to = state.filters.to ? new Date(`${state.filters.to}T23:59:59`).getTime() : null

    return state.entries.filter((entry) => {
      const category = state.categories.find((item) => item.id === entry.categoryId)
      const occurredAt = new Date(entry.occurredAt).getTime()
      const matchesKind = state.filters.kind === 'all' || entry.kind === state.filters.kind
      const matchesCategory =
        state.filters.categoryId === 'all' || entry.categoryId === state.filters.categoryId
      const matchesKeyword =
        !keyword ||
        entry.note.toLowerCase().includes(keyword) ||
        category?.name.toLowerCase().includes(keyword)
      const matchesFrom = from === null || occurredAt >= from
      const matchesTo = to === null || occurredAt <= to

      return matchesKind && matchesCategory && matchesKeyword && matchesFrom && matchesTo
    })
  })

  const getCategoryName = (categoryId: string) =>
    state.categories.find((category) => category.id === categoryId)?.name ?? '未分类'

  const createEmptyDraft = (kind = state.lastEntryDefaults.kind): EntryDraft => ({
    kind,
    categoryId:
      state.categories.find(
        (category) => category.id === state.lastEntryDefaults.categoryId && category.kind === kind,
      )?.id ??
      state.categories.find((category) => category.kind === kind)?.id ??
      '',
    amount: 0,
    currency: state.lastEntryDefaults.currency,
    occurredAt: toDateInputValue(new Date()),
    note: '',
  })

  const fileToVoucher = (file: File): Promise<VoucherImage> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () =>
        resolve({
          id: createId(),
          name: file.name,
          type: file.type,
          dataUrl: String(reader.result),
        })
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })

  return {
    addCategory,
    addCurrency,
    createEmptyDraft,
    deleteEntries,
    deleteEntry,
    fileToVoucher,
    filteredEntries,
    getCategoryName,
    initialize,
    saveEntry,
    state: readonly(state),
    writableState: state,
  }
}
