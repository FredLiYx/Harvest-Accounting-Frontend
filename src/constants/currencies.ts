import type { CurrencyCode, CurrencyOption } from '../types/accounting'

const now = '2026-01-01T00:00:00.000Z'

export const defaultCurrencies: CurrencyOption[] = [
  { code: 'CNY', name: '人民币', symbol: '¥', isDefault: true, createdAt: now },
  { code: 'USD', name: '美元', symbol: '$', isDefault: true, createdAt: now },
  { code: 'EUR', name: '欧元', symbol: '€', isDefault: true, createdAt: now },
  { code: 'JPY', name: '日元', symbol: '¥', isDefault: true, createdAt: now },
  { code: 'GBP', name: '英镑', symbol: '£', isDefault: true, createdAt: now },
  { code: 'HKD', name: '港币', symbol: 'HK$', isDefault: true, createdAt: now },
]

export const getCurrencySymbol = (code: CurrencyCode, currencies = defaultCurrencies) =>
  currencies.find((currency) => currency.code === code)?.symbol ?? code
