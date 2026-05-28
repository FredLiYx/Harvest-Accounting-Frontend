<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { getCurrencySymbol } from '../constants/currencies'
import { useAccountingStats } from '../composables/useAccountingStats'
import { useAccountingStore } from '../stores/accountingStore'
import type {
  AccountingEntry,
  CurrencyCode,
  EntryDraft,
  EntryKind,
  PeriodKind,
  VoucherImage,
} from '../types/accounting'
import { parseDateInputRange, toDateInputValue } from '../utils/datePeriods'
import ShareChart from './ShareChart.vue'
import TrendChart from './TrendChart.vue'

const store = useAccountingStore()
const state = store.writableState

const trendPeriod = ref<PeriodKind>('month')
const sharePeriod = ref<PeriodKind>('month')
const statsCurrency = ref<CurrencyCode>('CNY')
const selectedIds = ref<string[]>([])
const categoryName = ref('')
const categoryKind = ref<EntryKind>('expense')
const currencyCode = ref('')
const currencyName = ref('')
const currencySymbol = ref('')
const editingId = ref('')
const draft = ref<EntryDraft>(store.createEmptyDraft('expense'))
const today = toDateInputValue(new Date())
const monthStart = toDateInputValue(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
const trendFrom = ref(monthStart)
const trendTo = ref(today)
const shareFrom = ref(monthStart)
const shareTo = ref(today)

const categoriesRef = computed(() => state.categories)
const statsEntriesRef = computed(() =>
  state.entries.filter((entry) => (entry.currency ?? 'CNY') === statsCurrency.value),
)
const trendRange = computed(() => parseDateInputRange(trendFrom.value, trendTo.value))
const shareRange = computed(() => parseDateInputRange(shareFrom.value, shareTo.value))
const trendStats = useAccountingStats(statsEntriesRef, categoriesRef, trendPeriod, trendRange)
const shareStats = useAccountingStats(statsEntriesRef, categoriesRef, sharePeriod, shareRange)

const activeCategories = computed(() =>
  state.categories.filter((category) => category.kind === draft.value.kind),
)

const filterCategories = computed(() =>
  state.categories.filter((category) =>
    state.filters.kind === 'all' ? true : category.kind === state.filters.kind,
  ),
)

const selectedAll = computed(
  () => store.filteredEntries.value.length > 0 && selectedIds.value.length === store.filteredEntries.value.length,
)

const trendPeriodTitle = computed(
  () =>
    `${toDateInputValue(trendStats.currentRange.value.start)} 至 ${toDateInputValue(
      trendStats.currentRange.value.end,
    )}`,
)

const sharePeriodTitle = computed(
  () =>
    `${toDateInputValue(shareStats.currentRange.value.start)} 至 ${toDateInputValue(
      shareStats.currentRange.value.end,
    )}`,
)

const formatMoney = (amount: number, currency: CurrencyCode = statsCurrency.value) =>
  `${getCurrencySymbol(currency, state.currencies)}${amount.toFixed(2)}`

watch(
  () => draft.value.kind,
  (kind) => {
    const category = state.categories.find((item) => item.kind === kind)
    if (category && !state.categories.some((item) => item.id === draft.value.categoryId && item.kind === kind)) {
      draft.value.categoryId = category.id
    }
  },
)

watch(
  () => state.filters.kind,
  () => {
    state.filters.categoryId = 'all'
  },
)

onMounted(async () => {
  await store.initialize()
  draft.value = store.createEmptyDraft()
  statsCurrency.value = draft.value.currency
})

const submitEntry = async () => {
  if (!draft.value.amount || draft.value.amount <= 0 || !draft.value.categoryId) {
    return
  }

  const lastKind = draft.value.kind
  const lastCategoryId = draft.value.categoryId
  const lastCurrency = draft.value.currency

  await store.saveEntry(draft.value)
  editingId.value = ''
  draft.value = {
    ...store.createEmptyDraft(lastKind),
    categoryId: lastCategoryId,
    currency: lastCurrency,
  }
  statsCurrency.value = lastCurrency
}

const editEntry = (entry: AccountingEntry) => {
  editingId.value = entry.id
  draft.value = {
    id: entry.id,
    kind: entry.kind,
    categoryId: entry.categoryId,
    amount: entry.amount,
    currency: entry.currency ?? 'CNY',
    occurredAt: toDateInputValue(new Date(entry.occurredAt)),
    note: entry.note,
    voucher: entry.voucher,
  }
}

const cancelEdit = () => {
  editingId.value = ''
  draft.value = store.createEmptyDraft()
}

const attachVoucher = async (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) {
    return
  }

  draft.value.voucher = await store.fileToVoucher(file)
}

const removeVoucher = () => {
  draft.value.voucher = undefined
}

const addCategory = async () => {
  await store.addCategory(categoryKind.value, categoryName.value)
  categoryName.value = ''
}

const addCurrency = async () => {
  await store.addCurrency(currencyCode.value, currencyName.value, currencySymbol.value)
  const normalizedCode = currencyCode.value.trim().toUpperCase()
  if (normalizedCode) {
    statsCurrency.value = normalizedCode
    draft.value.currency = normalizedCode
  }
  currencyCode.value = ''
  currencyName.value = ''
  currencySymbol.value = ''
}

const toggleAll = () => {
  selectedIds.value = selectedAll.value ? [] : store.filteredEntries.value.map((entry) => entry.id)
}

const deleteSelected = async () => {
  await store.deleteEntries(selectedIds.value)
  selectedIds.value = []
}

const deleteEntry = async (id: string) => {
  await store.deleteEntry(id)
  selectedIds.value = selectedIds.value.filter((selectedId) => selectedId !== id)
}

const setVoucherPreview = (voucher: VoucherImage | undefined) => voucher?.dataUrl ?? ''
</script>

<template>
  <main class="app-shell">
    <header class="topbar">
      <div>
        <p class="eyebrow">离线 IndexedDB</p>
        <h1>Harvest Accounting</h1>
      </div>
      <div class="account-chip">{{ state.users[0]?.displayName ?? '本机用户' }}</div>
    </header>

    <section class="summary-grid">
      <article>
        <span>总收入 · {{ statsCurrency }}</span>
        <strong>{{ formatMoney(shareStats.totals.value.income) }}</strong>
      </article>
      <article>
        <span>总支出 · {{ statsCurrency }}</span>
        <strong>{{ formatMoney(shareStats.totals.value.expense) }}</strong>
      </article>
      <article>
        <span>净收入 · {{ statsCurrency }}</span>
        <strong :class="{ negative: shareStats.totals.value.net < 0 }">
          {{ formatMoney(shareStats.totals.value.net) }}
        </strong>
      </article>
    </section>

    <section class="workspace">
      <div class="left-column">
        <form class="entry-form" @submit.prevent="submitEntry">
          <div class="section-head">
            <h2>{{ editingId ? '编辑收支项' : '新增收支项' }}</h2>
            <button v-if="editingId" type="button" class="ghost" @click="cancelEdit">取消</button>
          </div>

          <div class="segmented">
            <label>
              <input v-model="draft.kind" type="radio" value="income" />
              <span>收入</span>
            </label>
            <label>
              <input v-model="draft.kind" type="radio" value="expense" />
              <span>支出</span>
            </label>
          </div>

          <div class="amount-row">
            <label>
              金额
              <input v-model.number="draft.amount" type="number" min="0" step="0.01" required />
            </label>
            <label>
              币种
              <select v-model="draft.currency" required>
                <option v-for="currency in state.currencies" :key="currency.code" :value="currency.code">
                  {{ currency.code }} · {{ currency.name }}
                </option>
              </select>
            </label>
          </div>

          <label>
            类型
            <select v-model="draft.categoryId" required>
              <option v-for="category in activeCategories" :key="category.id" :value="category.id">
                {{ category.name }}
              </option>
            </select>
          </label>

          <label>
            日期
            <input v-model="draft.occurredAt" type="date" required />
          </label>

          <label>
            备注
            <textarea v-model="draft.note" rows="3" placeholder="可填写用途、来源或说明"></textarea>
          </label>

          <label>
            凭证照片
            <input type="file" accept="image/*" @change="attachVoucher" />
          </label>
          <div v-if="draft.voucher" class="voucher-preview">
            <img :src="setVoucherPreview(draft.voucher)" alt="凭证预览" />
            <button type="button" class="ghost" @click="removeVoucher">移除</button>
          </div>

          <button type="submit" class="primary">{{ editingId ? '保存修改' : '保存记录' }}</button>
        </form>

        <section class="category-manager">
          <div class="section-head">
            <h2>自定义类型</h2>
          </div>
          <div class="inline-form">
            <select v-model="categoryKind">
              <option value="income">收入</option>
              <option value="expense">支出</option>
            </select>
            <input v-model="categoryName" placeholder="类型名称" />
            <button type="button" class="secondary" @click="addCategory">新增</button>
          </div>
        </section>

        <section class="currency-manager">
          <div class="section-head">
            <h2>自定义币种</h2>
          </div>
          <div class="currency-form">
            <input v-model="currencyCode" maxlength="8" placeholder="代码，如 SGD" />
            <input v-model="currencyName" placeholder="名称，如 新加坡元" />
            <input v-model="currencySymbol" maxlength="6" placeholder="符号，如 S$" />
            <button type="button" class="secondary" @click="addCurrency">新增</button>
          </div>
        </section>
      </div>

      <section class="analytics">
        <div class="analytics-toolbar">
          <div>
            <p class="eyebrow">统计币种</p>
            <h2>{{ statsCurrency }}</h2>
          </div>
          <select v-model="statsCurrency">
            <option v-for="currency in state.currencies" :key="currency.code" :value="currency.code">
              {{ currency.code }} · {{ currency.name }}
            </option>
          </select>
        </div>

        <section class="chart-panel">
          <div class="analytics-toolbar">
            <div>
              <p class="eyebrow">趋势图时段</p>
              <h2>{{ trendPeriodTitle }}</h2>
            </div>
            <select v-model="trendPeriod">
              <option value="day">日</option>
              <option value="week">周</option>
              <option value="month">月</option>
              <option value="quarter">季度</option>
              <option value="year">年份</option>
            </select>
          </div>
          <div class="range-row">
            <label>
              从
              <input v-model="trendFrom" type="date" />
            </label>
            <label>
              到
              <input v-model="trendTo" type="date" />
            </label>
          </div>
          <TrendChart :points="trendStats.trend.value" />
        </section>

        <section class="chart-panel">
          <div class="analytics-toolbar">
            <div>
              <p class="eyebrow">饼图时段</p>
              <h2>{{ sharePeriodTitle }}</h2>
            </div>
            <select v-model="sharePeriod">
              <option value="day">日</option>
              <option value="week">周</option>
              <option value="month">月</option>
              <option value="quarter">季度</option>
              <option value="year">年份</option>
            </select>
          </div>
          <div class="range-row">
            <label>
              从
              <input v-model="shareFrom" type="date" />
            </label>
            <label>
              到
              <input v-model="shareTo" type="date" />
            </label>
          </div>
          <div class="share-grid">
            <ShareChart
              title="收入类型占比"
              :shares="shareStats.incomeShares.value"
              :currency-symbol="getCurrencySymbol(statsCurrency, state.currencies)"
            />
            <ShareChart
              title="支出类型占比"
              :shares="shareStats.expenseShares.value"
              :currency-symbol="getCurrencySymbol(statsCurrency, state.currencies)"
            />
          </div>
        </section>
      </section>
    </section>

    <section class="management">
      <div class="records">
        <div class="section-head">
          <h2>收支明细</h2>
          <button type="button" class="ghost" :disabled="selectedIds.length === 0" @click="deleteSelected">
            批量删除
          </button>
        </div>

        <div class="filters">
          <select v-model="state.filters.kind">
            <option value="all">全部收支</option>
            <option value="income">收入</option>
            <option value="expense">支出</option>
          </select>
          <select v-model="state.filters.categoryId">
            <option value="all">全部类型</option>
            <option v-for="category in filterCategories" :key="category.id" :value="category.id">
              {{ category.name }}
            </option>
          </select>
          <input v-model="state.filters.keyword" placeholder="搜索类型或备注" />
          <input v-model="state.filters.from" type="date" />
          <input v-model="state.filters.to" type="date" />
        </div>

        <div class="record-table">
          <div class="table-head">
            <label><input type="checkbox" :checked="selectedAll" @change="toggleAll" /></label>
            <span>日期</span>
            <span>类型</span>
            <span>备注</span>
            <span>币种</span>
            <span>金额</span>
            <span>操作</span>
          </div>
          <div v-for="entry in store.filteredEntries.value" :key="entry.id" class="table-row">
            <label><input v-model="selectedIds" type="checkbox" :value="entry.id" /></label>
            <span>{{ toDateInputValue(new Date(entry.occurredAt)) }}</span>
            <span>{{ store.getCategoryName(entry.categoryId) }}</span>
            <span>{{ entry.note || '无备注' }}</span>
            <span>{{ entry.currency ?? 'CNY' }}</span>
            <strong :class="entry.kind">
              {{ entry.kind === 'income' ? '+' : '-' }}{{ formatMoney(entry.amount, entry.currency ?? 'CNY') }}
            </strong>
            <span class="row-actions">
              <button type="button" class="ghost" @click="editEntry(entry)">编辑</button>
              <button type="button" class="ghost danger" @click="deleteEntry(entry.id)">删除</button>
            </span>
          </div>
          <p v-if="store.filteredEntries.value.length === 0" class="empty-state">暂无符合条件的记录</p>
        </div>
      </div>
    </section>
  </main>
</template>
