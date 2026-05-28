import { computed, type Ref } from 'vue'
import type {
  AccountingEntry,
  CategoryShare,
  EntryCategory,
  EntryKind,
  PeriodKind,
  PeriodRange,
  PeriodSummary,
  SummaryTotals,
} from '../types/accounting'
import { enumeratePeriodRanges, formatPeriodLabel, isWithinRange } from '../utils/datePeriods'

const roundMoney = (value: number) => Math.round(value * 100) / 100

const sumEntries = (entries: AccountingEntry[]): SummaryTotals => {
  const income = entries
    .filter((entry) => entry.kind === 'income')
    .reduce((total, entry) => total + entry.amount, 0)
  const expense = entries
    .filter((entry) => entry.kind === 'expense')
    .reduce((total, entry) => total + entry.amount, 0)

  return {
    income: roundMoney(income),
    expense: roundMoney(expense),
    net: roundMoney(income - expense),
  }
}

export const useAccountingStats = (
  entries: Ref<AccountingEntry[]>,
  categories: Ref<EntryCategory[]>,
  period: Ref<PeriodKind>,
  range: Ref<PeriodRange>,
) => {
  const currentEntries = computed(() =>
    entries.value.filter((entry) => isWithinRange(entry.occurredAt, range.value)),
  )

  const totals = computed(() => sumEntries(currentEntries.value))

  const trend = computed<PeriodSummary[]>(() =>
    enumeratePeriodRanges(period.value, range.value).map((periodRange) => {
      const rangeEntries = entries.value.filter((entry) => isWithinRange(entry.occurredAt, periodRange))
      return {
        ...sumEntries(rangeEntries),
        label: formatPeriodLabel(period.value, periodRange),
        start: periodRange.start.toISOString(),
        end: periodRange.end.toISOString(),
      }
    }),
  )

  const getCategoryShares = (kind: EntryKind) =>
    computed<CategoryShare[]>(() => {
      const kindEntries = currentEntries.value.filter((entry) => entry.kind === kind)
      const total = kindEntries.reduce((sum, entry) => sum + entry.amount, 0)

      return categories.value
        .filter((category) => category.kind === kind)
        .map((category) => {
          const amount = kindEntries
            .filter((entry) => entry.categoryId === category.id)
            .reduce((sum, entry) => sum + entry.amount, 0)

          return {
            categoryId: category.id,
            categoryName: category.name,
            kind,
            amount: roundMoney(amount),
            percent: total === 0 ? 0 : Math.round((amount / total) * 1000) / 10,
          }
        })
        .filter((share) => share.amount > 0)
        .sort((a, b) => b.amount - a.amount)
    })

  return {
    currentEntries,
    currentRange: range,
    incomeShares: getCategoryShares('income'),
    expenseShares: getCategoryShares('expense'),
    totals,
    trend,
  }
}
