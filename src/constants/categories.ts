import type { EntryCategory, EntryKind } from '../types/accounting'

const now = '2026-01-01T00:00:00.000Z'

export const defaultCategories: EntryCategory[] = [
  { id: 'income-salary', name: '工资', kind: 'income', isDefault: true, createdAt: now },
  { id: 'income-bonus', name: '奖金', kind: 'income', isDefault: true, createdAt: now },
  { id: 'income-loan', name: '贷款', kind: 'income', isDefault: true, createdAt: now },
  { id: 'income-borrow', name: '借款', kind: 'income', isDefault: true, createdAt: now },
  { id: 'expense-food', name: '餐饮', kind: 'expense', isDefault: true, createdAt: now },
  { id: 'expense-entertainment', name: '娱乐', kind: 'expense', isDefault: true, createdAt: now },
  { id: 'expense-rent', name: '房租', kind: 'expense', isDefault: true, createdAt: now },
  { id: 'expense-repayment', name: '还款', kind: 'expense', isDefault: true, createdAt: now },
  { id: 'expense-medical', name: '医疗', kind: 'expense', isDefault: true, createdAt: now },
]

export const getDefaultCategoryId = (kind: EntryKind) =>
  defaultCategories.find((category) => category.kind === kind)?.id ?? ''
