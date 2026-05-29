import { computed, reactive, readonly } from 'vue'
import { accountApi, type AuthCredentials, type RegisterPayload } from '../api/accountApi'
import { catalogApi } from '../api/catalogApi'
import { localVoucherApi } from '../api/localVoucherApi'
import { syncApi, type SyncResult } from '../api/syncApi'
import { voucherApi } from '../api/voucherApi'
import { accountingDb, seedDefaults } from '../db/indexedDb'
import type {
  AccountUser,
  AccountingEntry,
  CurrencyCode,
  CurrencyOption,
  EntryCategory,
  EntryDraft,
  EntryFilters,
  EntryId,
  EntryKind,
  LocalVoucherFile,
  VoucherFile,
  VoucherImage,
} from '../types/accounting'
import { toDateInputValue } from '../utils/datePeriods'

const LOCAL_USER_ID = 'local-user'
const LOCAL_EMAIL = 'guest'
const createId = () => `${Date.now().toString(36)}-${crypto.randomUUID()}`

const state = reactive({
  initialized: false,
  loading: false,
  syncing: false,
  checkingBackend: false,
  backendConnected: false,
  error: '',
  token: '',
  lastSyncedAt: '',
  activeUserId: LOCAL_USER_ID,
  users: [] as AccountUser[],
  entries: [] as AccountingEntry[],
  categories: [] as EntryCategory[],
  currencies: [] as CurrencyOption[],
  vouchers: [] as LocalVoucherFile[],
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

const hasAuth = () => Boolean(state.token)
const activeUser = () => state.users[0]
const activeEmail = () => activeUser()?.email ?? LOCAL_EMAIL

const sortEntries = (entries: AccountingEntry[]) =>
  [...entries]
    .filter((entry) => !entry.deletedAt && entry.userId === state.activeUserId)
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())

const visibleCategories = (categories: EntryCategory[]) => {
  const seen = new Set<string>()
  return categories
    .filter((category) => !category.deletedAt)
    .filter((category) => category.isDefault || category.userId === state.activeUserId)
    .filter((category) => {
      const key = `${category.kind}:${category.name}`
      if (seen.has(key)) {
        return false
      }
      seen.add(key)
      return true
    })
}

const visibleCurrencies = (currencies: CurrencyOption[]) =>
  currencies
    .filter((currency) => !currency.deletedAt)
    .filter((currency) => currency.isDefault || currency.userId === state.activeUserId)
    .sort((a, b) => a.code.localeCompare(b.code))

const refreshLocalState = async () => {
  const [entries, categories, currencies, users, vouchers] = await Promise.all([
    accountingDb.getEntries(),
    accountingDb.getCategories(),
    accountingDb.getCurrencies(),
    accountingDb.getUsers(),
    accountingDb.getVouchers(),
  ])

  state.entries = sortEntries(entries)
  state.categories = visibleCategories(categories)
  state.currencies = visibleCurrencies(currencies)
  state.vouchers = vouchers
  if (!hasAuth()) {
    state.users = users.filter((user) => user.id === LOCAL_USER_ID)
    state.activeUserId = LOCAL_USER_ID
  }

  const lastEntry = state.entries[0]
  if (lastEntry) {
    state.lastEntryDefaults = {
      kind: lastEntry.kind,
      categoryId: lastEntry.categoryId,
      currency: lastEntry.currency ?? 'CNY',
    }
  }
}

const setSession = async (user: AccountUser, token: string, lastSyncedAt = '') => {
  const users = await accountingDb.getUsers()
  const localUser = users.find((item) => item.id === user.id)
  const mergedUser = {
    ...localUser,
    ...user,
    voucherDirectoryName: localUser?.voucherDirectoryName,
    voucherDirectoryHandle: localUser?.voucherDirectoryHandle,
  }
  state.token = token
  state.activeUserId = mergedUser.id
  state.lastSyncedAt = lastSyncedAt
  state.users = [mergedUser]
  await accountingDb.saveUser(mergedUser)
  accountApi.saveSession({ user: mergedUser, token, lastSyncedAt })
}

const ensureVoucherDirectoryName = async (directoryPath?: string) => {
  const user = activeUser()
  if (!user) {
    return
  }
  const nextUser = {
    ...user,
    voucherDirectoryName: directoryPath ?? 'Documents/HarvestAccounting',
  }
  await accountingDb.saveUser(nextUser)
  state.users = [nextUser]
}

const removeStoredVoucherFile = async (voucher: LocalVoucherFile) => {
  try {
    await localVoucherApi.remove(voucher.localPath)
  } catch {
    // Physical cleanup is best-effort; metadata deletion should still proceed.
  }
}

const copyFileToVoucherDirectory = async (
  source: File | Blob,
  fileName: string,
  entryId: string,
  voucherId = createId(),
  mimeType = source.type || 'application/octet-stream',
) => {
  const voucher = await localVoucherApi.save(source, {
    voucherId,
    entryId,
    fileName,
    mimeType,
    userEmail: activeEmail(),
  })
  await ensureVoucherDirectoryName(voucher.directoryPath)
  await accountingDb.saveVoucher(voucher)
  return voucher
}

const getVoucherBlob = async (voucher: LocalVoucherFile) => {
  if (voucher.localPath) {
    return localVoucherApi.read(voucher.localPath, voucher.mimeType)
  }
  throw new Error('找不到本地凭证文件')
}

const voucherToEntryVoucher = (voucher: LocalVoucherFile | VoucherFile): VoucherImage => ({
  id: voucher.id,
  name: 'fileName' in voucher ? voucher.fileName : '',
  type: 'mimeType' in voucher ? voucher.mimeType : '',
  dataUrl: null,
})

const downloadPulledVouchers = async (vouchers: VoucherFile[] = []) => {
  if (!state.token) {
    return
  }

  for (const voucher of vouchers) {
    if (voucher.deletedAt) {
      await accountingDb.deleteVoucher(voucher.id)
      continue
    }
    if (!voucher.downloadUrl || !voucher.entryId) {
      continue
    }
    const blob = await voucherApi.download(state.token, voucher.downloadUrl)
    await copyFileToVoucherDirectory(blob, voucher.fileName, voucher.entryId, voucher.id, voucher.mimeType)
  }
}

const mergePulledData = async (data: SyncResult) => {
  const vouchers = data.vouchers ?? []
  const voucherByEntry = new Map(vouchers.filter((voucher) => !voucher.deletedAt).map((voucher) => [voucher.entryId, voucher]))
  const entries = data.entries.map((entry) => {
    const voucher = voucherByEntry.get(entry.id)
    return voucher ? { ...entry, voucher: voucherToEntryVoucher(voucher) } : entry
  })

  await Promise.all([
    accountingDb.deleteEntries(entries.filter((entry) => entry.deletedAt).map((entry) => entry.id)),
    accountingDb.saveEntries(entries.filter((entry) => !entry.deletedAt)),
    accountingDb.deleteCategories(data.categories.filter((category) => category.deletedAt).map((category) => category.id)),
    accountingDb.saveCategories(data.categories.filter((category) => !category.deletedAt)),
    accountingDb.deleteCurrencies(data.currencies.filter((currency) => currency.deletedAt).map((currency) => currency.code)),
    accountingDb.saveCurrencies(data.currencies.filter((currency) => !currency.deletedAt)),
    downloadPulledVouchers(vouchers),
  ])

  state.lastSyncedAt = data.syncedAt
  if (state.token && activeUser()) {
    accountApi.saveSession({ user: activeUser(), token: state.token, lastSyncedAt: state.lastSyncedAt })
  }
}

const syncNow = async () => {
  if (!state.token) {
    return
  }

  if (!state.backendConnected) {
    state.backendConnected = await accountApi.checkBackendConnection()
    if (!state.backendConnected) {
      state.error = '未连接后端，已保留当前登录状态并暂停同步'
      return
    }
  }

  state.syncing = true
  state.error = ''
  try {
    const [entries, categories, currencies] = await Promise.all([
      accountingDb.getEntries(),
      accountingDb.getCategories(),
      accountingDb.getCurrencies(),
    ])
    await syncApi.push(state.token, {
      entries: entries.filter((entry) => entry.userId === state.activeUserId),
      categories: categories.filter((category) => !category.isDefault && category.userId === state.activeUserId),
      currencies: currencies.filter((currency) => !currency.isDefault && currency.userId === state.activeUserId),
      clientSyncedAt: state.lastSyncedAt || undefined,
    })
    await mergePulledData(await syncApi.pull(state.token, state.lastSyncedAt || undefined))
    await refreshLocalState()
  } catch (error) {
    state.error = error instanceof Error ? error.message : '同步失败'
    if (error instanceof TypeError) {
      state.backendConnected = false
      state.error = '未连接后端，已保留当前登录状态并暂停同步'
    }
    throw error
  } finally {
    state.syncing = false
  }
}

const getGuestData = async () => {
  const [entries, categories, currencies] = await Promise.all([
    accountingDb.getEntries(),
    accountingDb.getCategories(),
    accountingDb.getCurrencies(),
  ])
  return {
    entries: entries.filter((entry) => entry.userId === LOCAL_USER_ID && !entry.deletedAt),
    categories: categories.filter((category) => !category.isDefault && category.userId === LOCAL_USER_ID && !category.deletedAt),
    currencies: currencies.filter((currency) => !currency.isDefault && currency.userId === LOCAL_USER_ID && !currency.deletedAt),
  }
}

const hasGuestData = async () => {
  const guest = await getGuestData()
  return guest.entries.length > 0 || guest.categories.length > 0 || guest.currencies.length > 0
}

const migrateGuestData = async () => {
  const guest = await getGuestData()
  const now = new Date().toISOString()
  await Promise.all([
    accountingDb.saveEntries(guest.entries.map((entry) => ({ ...entry, userId: state.activeUserId, updatedAt: now }))),
    accountingDb.saveCategories(guest.categories.map((category) => ({ ...category, userId: state.activeUserId, updatedAt: now }))),
    accountingDb.saveCurrencies(guest.currencies.map((currency) => ({ ...currency, userId: state.activeUserId, updatedAt: now }))),
  ])
  await syncNow()
}

export const useAccountingStore = () => {
  const initialize = async () => {
    if (state.initialized || state.loading) {
      return
    }
    state.loading = true
    state.checkingBackend = true
    state.error = ''
    try {
      await seedDefaults()
      state.backendConnected = await accountApi.checkBackendConnection()
      const session = accountApi.loadSession()
      if (session) {
        await setSession(session.user, session.token, session.lastSyncedAt ?? '')
        if (state.backendConnected) {
          try {
            await syncNow()
          } catch {
            // Keep the cached login session usable when the backend cannot be reached.
          }
        } else {
          state.error = '未连接后端，已保留当前登录状态并暂停同步'
        }
      }
      await refreshLocalState()
      state.initialized = true
    } catch (error) {
      state.error = error instanceof Error ? error.message : '初始化失败'
    } finally {
      state.checkingBackend = false
      state.loading = false
    }
  }

  const signIn = async (credentials: AuthCredentials, syncGuestData = false) => {
    state.backendConnected = await accountApi.checkBackendConnection()
    if (!state.backendConnected) {
      throw new Error('未连接后端，只能以游客身份使用')
    }
    const session = await accountApi.signIn(credentials)
    await setSession(session.user, session.token, session.lastSyncedAt ?? '')
    if (syncGuestData) {
      await migrateGuestData()
    }
    await syncNow()
    await refreshLocalState()
  }

  const register = async (payload: RegisterPayload, syncGuestData = false) => {
    state.backendConnected = await accountApi.checkBackendConnection()
    if (!state.backendConnected) {
      throw new Error('未连接后端，只能以游客身份使用')
    }
    const session = await accountApi.register(payload)
    await setSession(session.user, session.token, session.lastSyncedAt ?? '')
    if (syncGuestData) {
      await migrateGuestData()
    }
    await syncNow()
    await refreshLocalState()
  }

  const signOut = async () => {
    if (state.token) {
      await accountApi.signOut(state.token)
    }
    state.token = ''
    state.lastSyncedAt = ''
    state.activeUserId = LOCAL_USER_ID
    await refreshLocalState()
  }

  const saveEntry = async (draft: EntryDraft, voucherFile?: File) => {
    const now = new Date().toISOString()
    const existing = draft.id ? state.entries.find((entry) => entry.id === draft.id) : undefined
    const voucherId = voucherFile ? createId() : draft.voucher?.id
    const entry: AccountingEntry = {
      id: draft.id ?? createId(),
      userId: state.activeUserId,
      kind: draft.kind,
      categoryId: draft.categoryId,
      amount: Number(draft.amount),
      currency: draft.currency,
      occurredAt: new Date(draft.occurredAt).toISOString(),
      note: draft.note.trim(),
      voucher: voucherFile
        ? { id: voucherId as string, name: voucherFile.name, type: voucherFile.type || 'application/octet-stream' }
        : draft.voucher,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    }
    try {
      await accountingDb.saveEntry(entry)
      if (voucherFile) {
        if (existing?.voucher?.id) {
          try {
            await deleteVoucher(existing.id)
          } catch {
            // Replacing a voucher should not fail the new local save if old cleanup is blocked.
          }
        }
        const localVoucher = await copyFileToVoucherDirectory(voucherFile, voucherFile.name, entry.id, voucherId)
        entry.voucher = voucherToEntryVoucher(localVoucher)
        if (state.token) {
          try {
            await syncNow()
            const remoteVoucher = await voucherApi.upload(state.token, voucherFile, entry.id)
            entry.voucher = voucherToEntryVoucher(remoteVoucher)
          } catch {
            state.error = '记录已保存到本地，后端凭证同步稍后重试'
          }
        }
        await accountingDb.saveEntry(entry)
      }
      state.lastEntryDefaults = { kind: entry.kind, categoryId: entry.categoryId, currency: entry.currency }
      try {
        await syncNow()
      } catch {
        state.error = '记录已保存到本地，后端同步稍后重试'
      }
    } finally {
      await refreshLocalState()
    }
  }

  const deleteEntry = async (id: EntryId) => {
    const existing = state.entries.find((entry) => entry.id === id)
    if (!existing) {
      return
    }

    const voucher = getVoucherFile(existing)
    if (voucher) {
      await removeStoredVoucherFile(voucher)
      await accountingDb.deleteVoucher(voucher.id)
    }

    if (existing.voucher?.id && state.token && state.backendConnected) {
      try {
        await voucherApi.delete(state.token, existing.voucher.id)
      } catch {
        // Entry deletion must not be blocked by voucher cleanup.
      }
    }

    if (existing && state.token) {
      await accountingDb.saveEntry({
        ...existing,
        voucher: undefined,
        updatedAt: new Date().toISOString(),
        deletedAt: new Date().toISOString(),
      })
    } else {
      await accountingDb.deleteEntry(id)
    }

    state.entries = state.entries.filter((entry) => entry.id !== id)
    try {
      await syncNow()
    } catch {
      // Keep the local deletion visible; it will be retried on the next sync.
    }
    await refreshLocalState()
  }

  const deleteEntries = async (ids: EntryId[]) => {
    for (const id of ids) {
      await deleteEntry(id)
    }
  }

  const addCategory = async (kind: EntryKind, name: string) => {
    const now = new Date().toISOString()
    await accountingDb.saveCategory({
      id: `${kind}-${createId()}`,
      userId: state.activeUserId,
      name: name.trim(),
      kind,
      isDefault: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })
    await syncNow()
    await refreshLocalState()
  }

  const updateCategory = async (id: string, kind: EntryKind, name: string) => {
    const category = state.categories.find((item) => item.id === id)
    if (!category || category.isDefault || category.userId !== state.activeUserId) return
    const updated = state.token
      ? await catalogApi.updateCategory(state.token, id, name.trim(), kind)
      : { ...category, name: name.trim(), kind, updatedAt: new Date().toISOString() }
    await accountingDb.saveCategory(updated)
    await syncNow()
    await refreshLocalState()
  }

  const deleteCategory = async (id: string) => {
    const category = state.categories.find((item) => item.id === id)
    if (!category || category.isDefault || category.userId !== state.activeUserId) return
    if (state.token) await catalogApi.deleteCategory(state.token, id)
    await accountingDb.saveCategory({ ...category, updatedAt: new Date().toISOString(), deletedAt: new Date().toISOString() })
    await syncNow()
    await refreshLocalState()
  }

  const addCurrency = async (code: string, name: string, symbol: string) => {
    const now = new Date().toISOString()
    await accountingDb.saveCurrency({
      code: code.trim().toUpperCase(),
      userId: state.activeUserId,
      name: name.trim(),
      symbol: symbol.trim(),
      isDefault: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    })
    await syncNow()
    await refreshLocalState()
  }

  const updateCurrency = async (code: string, name: string, symbol: string) => {
    const currency = state.currencies.find((item) => item.code === code)
    if (!currency || currency.isDefault || currency.userId !== state.activeUserId) return
    const updated = state.token
      ? await catalogApi.updateCurrency(state.token, code, name.trim(), symbol.trim())
      : { ...currency, name: name.trim(), symbol: symbol.trim(), updatedAt: new Date().toISOString() }
    await accountingDb.saveCurrency(updated)
    await syncNow()
    await refreshLocalState()
  }

  const deleteCurrency = async (code: string) => {
    const currency = state.currencies.find((item) => item.code === code)
    if (!currency || currency.isDefault || currency.userId !== state.activeUserId) return
    if (state.token) await catalogApi.deleteCurrency(state.token, code)
    await accountingDb.saveCurrency({ ...currency, updatedAt: new Date().toISOString(), deletedAt: new Date().toISOString() })
    await syncNow()
    await refreshLocalState()
  }

  const getVoucherFile = (entry: AccountingEntry) =>
    state.vouchers.find((voucher) => voucher.id === entry.voucher?.id || voucher.entryId === entry.id)

  const deleteVoucher = async (entryId: string) => {
    const entry = state.entries.find((item) => item.id === entryId)
    const voucher = entry ? getVoucherFile(entry) : undefined
    if (!entry || !entry.voucher) return
    if (state.token) await voucherApi.delete(state.token, entry.voucher.id)
    if (voucher) {
      await removeStoredVoucherFile(voucher)
      await accountingDb.deleteVoucher(voucher.id)
    }
    await accountingDb.saveEntry({ ...entry, voucher: undefined, updatedAt: new Date().toISOString() })
    await syncNow()
    await refreshLocalState()
  }

  const changeVoucherDirectory = async () => {
    const currentUser = activeUser()
    if (!currentUser) {
      return
    }

    const nextUser: AccountUser = {
      ...currentUser,
      voucherDirectoryName: 'Documents/HarvestAccounting',
      voucherDirectoryHandle: undefined,
    }
    await accountingDb.saveUser(nextUser)
    state.users = [nextUser]
    await refreshLocalState()
  }

  const filteredEntries = computed(() => {
    const keyword = state.filters.keyword.trim().toLowerCase()
    const from = state.filters.from ? new Date(state.filters.from).getTime() : null
    const to = state.filters.to ? new Date(`${state.filters.to}T23:59:59`).getTime() : null
    return state.entries.filter((entry) => {
      const category = state.categories.find((item) => item.id === entry.categoryId)
      const occurredAt = new Date(entry.occurredAt).getTime()
      return (
        (state.filters.kind === 'all' || entry.kind === state.filters.kind) &&
        (state.filters.categoryId === 'all' || entry.categoryId === state.filters.categoryId) &&
        (!keyword || entry.note.toLowerCase().includes(keyword) || category?.name.toLowerCase().includes(keyword)) &&
        (from === null || occurredAt >= from) &&
        (to === null || occurredAt <= to)
      )
    })
  })

  const getCategoryName = (categoryId: string) =>
    state.categories.find((category) => category.id === categoryId)?.name ?? '未分类'

  const createEmptyDraft = (kind = state.lastEntryDefaults.kind): EntryDraft => ({
    kind,
    categoryId:
      state.categories.find((category) => category.id === state.lastEntryDefaults.categoryId && category.kind === kind)?.id ??
      state.categories.find((category) => category.kind === kind)?.id ??
      '',
    amount: 0,
    currency: state.lastEntryDefaults.currency,
    occurredAt: toDateInputValue(new Date()),
    note: '',
  })

  const fileToVoucher = (file: File): VoucherImage => ({
    id: createId(),
    name: file.name,
    type: file.type || 'application/octet-stream',
  })

  return {
    addCategory, addCurrency, createEmptyDraft, deleteCategory, deleteCurrency, deleteEntries, deleteEntry,
    changeVoucherDirectory, deleteVoucher, fileToVoucher, filteredEntries, getCategoryName, getVoucherBlob, getVoucherFile, hasGuestData,
    initialize, register, saveEntry, signIn, signOut, syncNow, updateCategory, updateCurrency,
    state: readonly(state), writableState: state,
  }
}
