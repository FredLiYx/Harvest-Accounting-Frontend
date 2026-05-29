<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { getCurrencySymbol } from '../constants/currencies'
import { useAccountingStats } from '../composables/useAccountingStats'
import { useAccountingStore } from '../stores/accountingStore'
import type { AccountingEntry, CurrencyCode, CurrencyOption, EntryCategory, EntryDraft, EntryKind, PeriodKind } from '../types/accounting'
import { parseDateInputRange, toDateInputValue } from '../utils/datePeriods'
import ShareChart from './ShareChart.vue'
import TrendChart from './TrendChart.vue'

const store = useAccountingStore()
const state = store.writableState

const showAuth = ref(false)
const authMode = ref<'sign-in' | 'register'>('sign-in')
const authEmail = ref('')
const authPassword = ref('')
const displayName = ref('')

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
const pendingVoucherFile = ref<File>()
const voucherInputKey = ref(0)
const draft = ref<EntryDraft>(store.createEmptyDraft('expense'))

const editingCategoryId = ref('')
const editingCategoryName = ref('')
const editingCategoryKind = ref<EntryKind>('expense')
const editingCurrencyCode = ref('')
const editingCurrencyName = ref('')
const editingCurrencySymbol = ref('')

const previewUrl = ref('')
const previewTitle = ref('')
const today = toDateInputValue(new Date())
const monthStart = toDateInputValue(new Date(new Date().getFullYear(), new Date().getMonth(), 1))
const trendFrom = ref(monthStart)
const trendTo = ref(today)
const shareFrom = ref(monthStart)
const shareTo = ref(today)

const isAuthenticated = computed(() => Boolean(state.token))
const currentUser = computed(() => state.users[0])
const trendRange = computed(() => parseDateInputRange(trendFrom.value, trendTo.value))
const shareRange = computed(() => parseDateInputRange(shareFrom.value, shareTo.value))
const statsEntries = computed(() => state.entries.filter((entry) => (entry.currency ?? 'CNY') === statsCurrency.value))
const categoriesRef = computed(() => state.categories)
const trendStats = useAccountingStats(statsEntries, categoriesRef, trendPeriod, trendRange)
const shareStats = useAccountingStats(statsEntries, categoriesRef, sharePeriod, shareRange)
const activeCategories = computed(() => state.categories.filter((category) => category.kind === draft.value.kind))
const filterCategories = computed(() => state.categories.filter((category) => state.filters.kind === 'all' || category.kind === state.filters.kind))
const editableCategories = computed(() => state.categories.filter((category) => !category.isDefault && category.userId === state.activeUserId))
const editableCurrencies = computed(() => state.currencies.filter((currency) => !currency.isDefault && currency.userId === state.activeUserId))
const selectedAll = computed(() => store.filteredEntries.value.length > 0 && selectedIds.value.length === store.filteredEntries.value.length)
const trendPeriodTitle = computed(() => `${toDateInputValue(trendStats.currentRange.value.start)} 至 ${toDateInputValue(trendStats.currentRange.value.end)}`)
const sharePeriodTitle = computed(() => `${toDateInputValue(shareStats.currentRange.value.start)} 至 ${toDateInputValue(shareStats.currentRange.value.end)}`)
const formatMoney = (amount: number, currency: CurrencyCode = statsCurrency.value) => `${getCurrencySymbol(currency, state.currencies)}${amount.toFixed(2)}`

watch(() => draft.value.kind, (kind) => {
  const category = state.categories.find((item) => item.kind === kind)
  if (category && !state.categories.some((item) => item.id === draft.value.categoryId && item.kind === kind)) {
    draft.value.categoryId = category.id
  }
})

watch(() => state.filters.kind, () => {
  state.filters.categoryId = 'all'
})

onMounted(async () => {
  await store.initialize()
  draft.value = store.createEmptyDraft()
  statsCurrency.value = draft.value.currency
})

const openAuth = (mode: 'sign-in' | 'register') => {
  if (!state.backendConnected) {
    window.alert('未连接后端，只能以游客身份使用')
    return
  }
  authMode.value = mode
  showAuth.value = true
}

const submitAuth = async () => {
  if (!state.backendConnected) {
    window.alert('未连接后端，只能以游客身份使用')
    return
  }
  const syncGuestData = (await store.hasGuestData()) && window.confirm('检测到游客身份下有本地数据，是否同步到当前账号？')
  if (authMode.value === 'register') {
    await store.register({ email: authEmail.value, displayName: displayName.value || authEmail.value, password: authPassword.value }, syncGuestData)
  } else {
    await store.signIn({ email: authEmail.value, password: authPassword.value }, syncGuestData)
  }
  showAuth.value = false
  draft.value = store.createEmptyDraft()
}

const submitEntry = async () => {
  if (!draft.value.amount || draft.value.amount <= 0 || !draft.value.categoryId) return
  try {
    await store.saveEntry(draft.value, pendingVoucherFile.value)
    editingId.value = ''
    pendingVoucherFile.value = undefined
    voucherInputKey.value += 1
    draft.value = {
      ...store.createEmptyDraft('expense'),
      categoryId: '',
      amount: 0,
      note: '',
      voucher: undefined,
    }
    window.alert('保存成功')
  } catch (error) {
    window.alert(error instanceof Error ? `保存失败：${error.message}` : '保存失败')
  }
}

const editEntry = (entry: AccountingEntry) => {
  editingId.value = entry.id
  pendingVoucherFile.value = undefined
  voucherInputKey.value += 1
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
  pendingVoucherFile.value = undefined
  voucherInputKey.value += 1
  draft.value = store.createEmptyDraft()
}

const attachVoucher = (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  pendingVoucherFile.value = file
  draft.value.voucher = store.fileToVoucher(file)
}

const removeVoucher = () => {
  pendingVoucherFile.value = undefined
  draft.value.voucher = undefined
  voucherInputKey.value += 1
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

const startEditCategory = (category: EntryCategory) => {
  editingCategoryId.value = category.id
  editingCategoryName.value = category.name
  editingCategoryKind.value = category.kind
}

const saveCategoryEdit = async () => {
  await store.updateCategory(editingCategoryId.value, editingCategoryKind.value, editingCategoryName.value)
  editingCategoryId.value = ''
}

const startEditCurrency = (currency: CurrencyOption) => {
  editingCurrencyCode.value = currency.code
  editingCurrencyName.value = currency.name
  editingCurrencySymbol.value = currency.symbol
}

const saveCurrencyEdit = async () => {
  await store.updateCurrency(editingCurrencyCode.value, editingCurrencyName.value, editingCurrencySymbol.value)
  editingCurrencyCode.value = ''
}

const toggleAll = () => {
  selectedIds.value = selectedAll.value ? [] : store.filteredEntries.value.map((entry) => entry.id)
}

const deleteSelected = async () => {
  await store.deleteEntries(selectedIds.value)
  selectedIds.value = []
}

const viewVoucher = async (entry: AccountingEntry) => {
  const voucher = store.getVoucherFile(entry)
  if (!voucher) {
    window.alert('凭证文件不存在，请重新上传')
    return
  }
  const file = await store.getVoucherBlob(voucher)
  const url = URL.createObjectURL(file)
  if (voucher.mimeType.startsWith('image/')) {
    previewUrl.value = url
    previewTitle.value = voucher.fileName
  } else if (voucher.mimeType === 'application/pdf') {
    window.open(url, '_blank', 'noopener')
  } else {
    URL.revokeObjectURL(url)
    window.alert('该类型文件无法在系统中预览，请在资源管理器中查看')
  }
}

const closePreview = () => {
  URL.revokeObjectURL(previewUrl.value)
  previewUrl.value = ''
  previewTitle.value = ''
}

const replaceVoucher = async (entry: AccountingEntry, event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  await store.saveEntry({
    id: entry.id,
    kind: entry.kind,
    categoryId: entry.categoryId,
    amount: entry.amount,
    currency: entry.currency,
    occurredAt: toDateInputValue(new Date(entry.occurredAt)),
    note: entry.note,
    voucher: entry.voucher,
  }, file)
  ;(event.target as HTMLInputElement).value = ''
}

const showExplorerHint = () => {
  const directoryName = currentUser.value?.voucherDirectoryName ?? 'Documents/HarvestAccounting'
  window.alert(`请打开凭证目录“${directoryName}”查看该文件`)
}

</script>

<template>
  <main class="app-shell">
    <header class="topbar">
      <div>
        <p class="eyebrow">
          {{
            isAuthenticated
              ? state.backendConnected
                ? '已连接后端 API'
                : '离线登录 · 暂停同步'
              : state.backendConnected
                ? '游客模式 · 可登录'
                : '游客模式 · 后端未连接'
          }}
        </p>
        <h1>Harvest Accounting</h1>
      </div>
      <div class="topbar-actions">
        <button v-if="isAuthenticated" type="button" class="secondary" :disabled="state.syncing" @click="store.syncNow">
          {{ state.syncing ? '同步中' : '立即同步' }}
        </button>
        <button v-if="isAuthenticated" type="button" class="ghost" @click="store.signOut">登出</button>
        <button
          v-else
          type="button"
          class="secondary"
          :disabled="!state.backendConnected || state.checkingBackend"
          @click="openAuth('sign-in')"
        >
          登录
        </button>
        <button
          v-if="!isAuthenticated"
          type="button"
          class="ghost"
          :disabled="!state.backendConnected || state.checkingBackend"
          @click="openAuth('register')"
        >
          注册
        </button>
        <div class="account-chip">{{ currentUser?.displayName ?? '游客' }}</div>
      </div>
    </header>

    <p v-if="state.error" class="status-line danger">{{ state.error }}</p>
    <p v-else-if="!state.backendConnected && !isAuthenticated" class="status-line">
      未连接后端，当前只能以游客身份使用。
    </p>
    <p v-else-if="currentUser?.voucherDirectoryName" class="status-line">凭证目录：{{ currentUser.voucherDirectoryName }}</p>

    <section v-if="showAuth" class="auth-panel">
      <form class="entry-form auth-form" @submit.prevent="submitAuth">
        <div class="section-head">
          <h2>{{ authMode === 'sign-in' ? '登录账户' : '注册账户' }}</h2>
          <button type="button" class="ghost" @click="showAuth = false">关闭</button>
        </div>
        <label>邮箱<input v-model.trim="authEmail" type="email" required /></label>
        <label v-if="authMode === 'register'">昵称<input v-model.trim="displayName" required /></label>
        <label>密码<input v-model="authPassword" type="password" minlength="8" required /></label>
        <button type="submit" class="primary">{{ authMode === 'sign-in' ? '登录' : '注册' }}</button>
      </form>
    </section>

    <section class="summary-grid">
      <article><span>总收入 · {{ statsCurrency }}</span><strong>{{ formatMoney(shareStats.totals.value.income) }}</strong></article>
      <article><span>总支出 · {{ statsCurrency }}</span><strong class="expense">{{ formatMoney(shareStats.totals.value.expense) }}</strong></article>
      <article><span>净收入 · {{ statsCurrency }}</span><strong :class="{ negative: shareStats.totals.value.net < 0 }">{{ formatMoney(shareStats.totals.value.net) }}</strong></article>
    </section>

    <section class="workspace">
      <div class="left-column">
        <form class="entry-form" @submit.prevent="submitEntry">
          <div class="section-head">
            <h2>{{ editingId ? '编辑收支项' : '新增收支项' }}</h2>
            <button v-if="editingId" type="button" class="ghost" @click="cancelEdit">取消</button>
          </div>
          <div class="segmented">
            <label><input v-model="draft.kind" type="radio" value="income" /><span>收入</span></label>
            <label><input v-model="draft.kind" type="radio" value="expense" /><span>支出</span></label>
          </div>
          <div class="amount-row">
            <label>金额<input v-model.number="draft.amount" type="number" min="0" step="0.01" required /></label>
            <label>币种<select v-model="draft.currency" required><option v-for="currency in state.currencies" :key="currency.code" :value="currency.code">{{ currency.code }} · {{ currency.name }}</option></select></label>
          </div>
          <label>类型<select v-model="draft.categoryId" required><option v-for="category in activeCategories" :key="category.id" :value="category.id">{{ category.name }}</option></select></label>
          <label>日期<input v-model="draft.occurredAt" type="date" required /></label>
          <label>备注<textarea v-model="draft.note" rows="3" placeholder="用途、来源或说明"></textarea></label>
          <label>凭证文件<input :key="voucherInputKey" type="file" @change="attachVoucher" /></label>
          <div v-if="draft.voucher" class="voucher-preview"><span>{{ draft.voucher.name }}</span><button type="button" class="ghost" @click="removeVoucher">移除</button></div>
          <button type="submit" class="primary">{{ editingId ? '保存修改' : '保存记录' }}</button>
        </form>

        <section class="category-manager">
          <div class="section-head"><h2>自定义类型</h2></div>
          <div class="inline-form">
            <select v-model="categoryKind"><option value="income">收入</option><option value="expense">支出</option></select>
            <input v-model="categoryName" placeholder="类型名称" />
            <button type="button" class="secondary" @click="addCategory">新增</button>
          </div>
        </section>

        <section class="currency-manager">
          <div class="section-head"><h2>自定义币种</h2></div>
          <div class="currency-form">
            <input v-model="currencyCode" maxlength="8" placeholder="代码，如 SGD" />
            <input v-model="currencyName" placeholder="名称，如 新加坡元" />
            <input v-model="currencySymbol" maxlength="6" placeholder="符号，如 S$" />
            <button type="button" class="secondary" @click="addCurrency">新增</button>
          </div>
        </section>

        <section class="custom-manager">
          <div class="section-head"><h2>自定义项管理</h2></div>
          <div class="custom-list">
            <article v-for="category in editableCategories" :key="category.id">
              <template v-if="editingCategoryId === category.id">
                <select v-model="editingCategoryKind"><option value="income">收入</option><option value="expense">支出</option></select>
                <input v-model="editingCategoryName" />
                <button type="button" class="secondary" @click="saveCategoryEdit">保存</button>
              </template>
              <template v-else>
                <span>{{ category.kind === 'income' ? '收入' : '支出' }} · {{ category.name }}</span>
                <button type="button" class="ghost" @click="startEditCategory(category)">编辑</button>
                <button type="button" class="ghost danger" @click="store.deleteCategory(category.id)">删除</button>
              </template>
            </article>
            <article v-for="currency in editableCurrencies" :key="currency.code">
              <template v-if="editingCurrencyCode === currency.code">
                <strong>{{ currency.code }}</strong><input v-model="editingCurrencyName" /><input v-model="editingCurrencySymbol" />
                <button type="button" class="secondary" @click="saveCurrencyEdit">保存</button>
              </template>
              <template v-else>
                <span>{{ currency.code }} · {{ currency.name }} · {{ currency.symbol }}</span>
                <button type="button" class="ghost" @click="startEditCurrency(currency)">编辑</button>
                <button type="button" class="ghost danger" @click="store.deleteCurrency(currency.code)">删除</button>
              </template>
            </article>
          </div>
        </section>
      </div>

      <section class="analytics">
        <div class="analytics-toolbar"><div><p class="eyebrow">统计币种</p><h2>{{ statsCurrency }}</h2></div><select v-model="statsCurrency"><option v-for="currency in state.currencies" :key="currency.code" :value="currency.code">{{ currency.code }} · {{ currency.name }}</option></select></div>
        <section class="chart-panel">
          <div class="analytics-toolbar"><div><p class="eyebrow">趋势图时段</p><h2>{{ trendPeriodTitle }}</h2></div><select v-model="trendPeriod"><option value="day">日</option><option value="week">周</option><option value="month">月</option><option value="quarter">季度</option><option value="year">年份</option></select></div>
          <div class="range-row"><label>从<input v-model="trendFrom" type="date" /></label><label>到<input v-model="trendTo" type="date" /></label></div>
          <TrendChart :points="trendStats.trend.value" />
        </section>
        <section class="chart-panel">
          <div class="analytics-toolbar"><div><p class="eyebrow">饼图时段</p><h2>{{ sharePeriodTitle }}</h2></div><select v-model="sharePeriod"><option value="day">日</option><option value="week">周</option><option value="month">月</option><option value="quarter">季度</option><option value="year">年份</option></select></div>
          <div class="range-row"><label>从<input v-model="shareFrom" type="date" /></label><label>到<input v-model="shareTo" type="date" /></label></div>
          <div class="share-grid"><ShareChart title="收入类型占比" :shares="shareStats.incomeShares.value" :currency-symbol="getCurrencySymbol(statsCurrency, state.currencies)" /><ShareChart title="支出类型占比" :shares="shareStats.expenseShares.value" :currency-symbol="getCurrencySymbol(statsCurrency, state.currencies)" /></div>
        </section>
      </section>
    </section>

    <section class="management">
      <div class="records">
        <div class="section-head">
          <h2>收支明细</h2>
          <span class="row-actions">
            <span class="directory-hint">
              凭证文件保存在：Documents\HarvestAccounting\{{ currentUser?.email ?? 'guest' }}
            </span>
            <button type="button" class="ghost" :disabled="selectedIds.length === 0" @click="deleteSelected">
              批量删除
            </button>
          </span>
        </div>
        <div class="filters">
          <select v-model="state.filters.kind"><option value="all">全部收支</option><option value="income">收入</option><option value="expense">支出</option></select>
          <select v-model="state.filters.categoryId"><option value="all">全部类型</option><option v-for="category in filterCategories" :key="category.id" :value="category.id">{{ category.name }}</option></select>
          <input v-model="state.filters.keyword" placeholder="搜索类型或备注" /><input v-model="state.filters.from" type="date" /><input v-model="state.filters.to" type="date" />
        </div>
        <div class="record-table">
          <div class="table-head"><label><input type="checkbox" :checked="selectedAll" @change="toggleAll" /></label><span>日期</span><span>类型</span><span>备注</span><span>币种</span><span>金额</span><span>凭证</span><span>操作</span></div>
          <div v-for="entry in store.filteredEntries.value" :key="entry.id" class="table-row">
            <label><input v-model="selectedIds" type="checkbox" :value="entry.id" /></label>
            <span>{{ toDateInputValue(new Date(entry.occurredAt)) }}</span><span>{{ store.getCategoryName(entry.categoryId) }}</span><span>{{ entry.note || '无备注' }}</span><span>{{ entry.currency ?? 'CNY' }}</span>
            <strong :class="entry.kind">{{ entry.kind === 'income' ? '+' : '-' }}{{ formatMoney(entry.amount, entry.currency ?? 'CNY') }}</strong>
            <span class="row-actions"><button type="button" class="ghost" :disabled="!entry.voucher" @click="viewVoucher(entry)">查看</button><button type="button" class="ghost danger" :disabled="!entry.voucher" @click="store.deleteVoucher(entry.id)">删除</button><label class="ghost file-action">覆盖<input type="file" @change="replaceVoucher(entry, $event)" /></label><button type="button" class="ghost" :disabled="!entry.voucher" @click="showExplorerHint">资源管理器</button></span>
            <span class="row-actions"><button type="button" class="ghost" @click="editEntry(entry)">编辑</button><button type="button" class="ghost danger" @click="store.deleteEntry(entry.id)">删除</button></span>
          </div>
          <p v-if="store.filteredEntries.value.length === 0" class="empty-state">暂无符合条件的记录</p>
        </div>
      </div>
    </section>

    <div v-if="previewUrl" class="modal-backdrop" @click.self="closePreview">
      <section class="preview-modal"><div class="section-head"><h2>{{ previewTitle }}</h2><button type="button" class="ghost" @click="closePreview">关闭</button></div><img :src="previewUrl" alt="凭证预览" /></section>
    </div>
  </main>
</template>
