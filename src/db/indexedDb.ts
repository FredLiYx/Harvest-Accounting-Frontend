import { defaultCategories } from '../constants/categories'
import { defaultCurrencies } from '../constants/currencies'
import type {
  AccountUser,
  AccountingEntry,
  CurrencyOption,
  EntryCategory,
  EntryId,
  LocalVoucherFile,
} from '../types/accounting'

const DB_NAME = 'harvest-accounting'
const DB_VERSION = 4

const STORES = {
  entries: 'entries',
  categories: 'categories',
  currencies: 'currencies',
  users: 'users',
  vouchers: 'vouchers',
} as const

let dbPromise: Promise<IDBDatabase> | null = null

const requestToPromise = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const transactionDone = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })

const createStore = (
  db: IDBDatabase,
  name: string,
  options?: IDBObjectStoreParameters,
) => (db.objectStoreNames.contains(name) ? null : db.createObjectStore(name, options))

export const openHarvestDb = () => {
  if (dbPromise) {
    return dbPromise
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      const entries = createStore(db, STORES.entries, { keyPath: 'id' })
      entries?.createIndex('userId', 'userId', { unique: false })
      entries?.createIndex('occurredAt', 'occurredAt', { unique: false })
      entries?.createIndex('categoryId', 'categoryId', { unique: false })

      const categories = createStore(db, STORES.categories, { keyPath: 'id' })
      categories?.createIndex('kind', 'kind', { unique: false })

      createStore(db, STORES.currencies, { keyPath: 'code' })
      createStore(db, STORES.users, { keyPath: 'id' })
      const vouchers = createStore(db, STORES.vouchers, { keyPath: 'id' })
      vouchers?.createIndex('entryId', 'entryId', { unique: false })
      vouchers?.createIndex('userEmail', 'userEmail', { unique: false })
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

  return dbPromise
}

const getAll = async <T>(storeName: string) => {
  const db = await openHarvestDb()
  const transaction = db.transaction(storeName, 'readonly')
  return requestToPromise<T[]>(transaction.objectStore(storeName).getAll())
}

const put = async <T>(storeName: string, value: T) => {
  const db = await openHarvestDb()
  const transaction = db.transaction(storeName, 'readwrite')
  transaction.objectStore(storeName).put(value)
  await transactionDone(transaction)
}

const putMany = async <T>(storeName: string, values: T[]) => {
  if (values.length === 0) {
    return
  }

  const db = await openHarvestDb()
  const transaction = db.transaction(storeName, 'readwrite')
  const store = transaction.objectStore(storeName)
  values.forEach((value) => store.put(value))
  await transactionDone(transaction)
}

const remove = async (storeName: string, id: string) => {
  const db = await openHarvestDb()
  const transaction = db.transaction(storeName, 'readwrite')
  transaction.objectStore(storeName).delete(id)
  await transactionDone(transaction)
}

const removeMany = async (storeName: string, ids: string[]) => {
  if (ids.length === 0) {
    return
  }

  const db = await openHarvestDb()
  const transaction = db.transaction(storeName, 'readwrite')
  const store = transaction.objectStore(storeName)
  ids.forEach((id) => store.delete(id))
  await transactionDone(transaction)
}

export const seedDefaults = async () => {
  const categories = await getAll<EntryCategory>(STORES.categories)
  const currencies = await getAll<CurrencyOption>(STORES.currencies)
  const db = await openHarvestDb()
  const transaction = db.transaction(
    [STORES.categories, STORES.currencies, STORES.users],
    'readwrite',
  )
  const categoryStore = transaction.objectStore(STORES.categories)
  const currencyStore = transaction.objectStore(STORES.currencies)
  const userStore = transaction.objectStore(STORES.users)

  if (categories.length === 0) {
    defaultCategories.forEach((category) => categoryStore.put(category))
  } else {
    categories
      .filter((category) => category.id === 'income-borrow' && category.isDefault)
      .forEach((category) => categoryStore.delete(category.id))
  }

  if (currencies.length === 0) {
    defaultCurrencies.forEach((currency) => currencyStore.put(currency))
  }

  const users = await requestToPromise<AccountUser[]>(userStore.getAll())
  if (users.length === 0) {
    userStore.put({
      id: 'local-user',
      displayName: '本地用户',
      createdAt: new Date().toISOString(),
    })
  }

  await transactionDone(transaction)
}

export const accountingDb = {
  getEntries: () => getAll<AccountingEntry>(STORES.entries),
  saveEntry: (entry: AccountingEntry) => put(STORES.entries, entry),
  saveEntries: (entries: AccountingEntry[]) => putMany(STORES.entries, entries),
  deleteEntry: (id: EntryId) => remove(STORES.entries, id),
  deleteEntries: (ids: EntryId[]) => removeMany(STORES.entries, ids),
  getCategories: () => getAll<EntryCategory>(STORES.categories),
  saveCategory: (category: EntryCategory) => put(STORES.categories, category),
  saveCategories: (categories: EntryCategory[]) => putMany(STORES.categories, categories),
  deleteCategory: (id: string) => remove(STORES.categories, id),
  deleteCategories: (ids: string[]) => removeMany(STORES.categories, ids),
  getCurrencies: () => getAll<CurrencyOption>(STORES.currencies),
  saveCurrency: (currency: CurrencyOption) => put(STORES.currencies, currency),
  saveCurrencies: (currencies: CurrencyOption[]) => putMany(STORES.currencies, currencies),
  deleteCurrency: (code: string) => remove(STORES.currencies, code),
  deleteCurrencies: (codes: string[]) => removeMany(STORES.currencies, codes),
  getUsers: () => getAll<AccountUser>(STORES.users),
  saveUser: (user: AccountUser) => put(STORES.users, user),
  getVouchers: () => getAll<LocalVoucherFile>(STORES.vouchers),
  saveVoucher: (voucher: LocalVoucherFile) => put(STORES.vouchers, voucher),
  deleteVoucher: (id: string) => remove(STORES.vouchers, id),
}
