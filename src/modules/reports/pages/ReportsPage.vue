<script setup lang="ts">
import {
  ArrowRightLeft,
  BadgeDollarSign,
  Boxes,
  CalendarRange,
  CircleGauge,
  CircleDollarSign,
  PackageCheck,
  PackageSearch,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  UserRoundPlus,
  UsersRound,
  UserCheck,
  Warehouse,
} from '@lucide/vue'
import { computed, markRaw, onMounted, ref, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '@/api/http'
import DateInput from '@/components/forms/DateInput.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import LoadingState from '@/components/ui/LoadingState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import DebtAgingPanel from '../components/DebtAgingPanel.vue'
import ReportRankingCard from '../components/ReportRankingCard.vue'
import { getReport } from '../api'
import type { ReportPage, ReportPayload } from '../types'

withDefaults(defineProps<{
  embedded?: boolean
}>(), {
  embedded: false,
})

interface SectionPresentation {
  icon: Component
  descriptionKey: string
  primaryKey: string
  metricKey: string
  secondaryKeys?: string[]
  money?: boolean
  inverse?: boolean
  chartType: 'bar' | 'line' | 'donut'
}

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const activeTab = ref<ReportPage>(
  route.query.tab === 'user' || route.query.tab === 'profitability' || route.query.tab === 'debt_aging' ? route.query.tab : 'product',
)
const start = ref(typeof route.query.start === 'string' ? route.query.start : '')
const end = ref(typeof route.query.end === 'string' ? route.query.end : '')
const loading = ref(false)
const error = ref('')
const reports = ref<Partial<Record<ReportPage, ReportPayload>>>({})
let requestNumber = 0

const tabs: Array<{ key: ReportPage; labelKey: string; icon: Component }> = [
  { key: 'product', labelKey: 'reports.productTab', icon: markRaw(PackageSearch) },
  { key: 'user', labelKey: 'reports.userTab', icon: markRaw(UsersRound) },
  { key: 'profitability', labelKey: 'reports.profitabilityTab', icon: markRaw(CircleDollarSign) },
  { key: 'debt_aging', labelKey: 'debtAging.title', icon: markRaw(CalendarRange) },
]

const presentations: Record<ReportPage, SectionPresentation[]> = {
  product: [
    { icon: markRaw(TrendingUp), descriptionKey: 'reports.sections.topProducts', primaryKey: 'product_name', metricKey: 'sold_quantity', chartType: 'bar' },
    { icon: markRaw(PackageCheck), descriptionKey: 'reports.sections.topItems', primaryKey: 'sku', metricKey: 'sold_quantity', secondaryKeys: ['product_name'], chartType: 'donut' },
    { icon: markRaw(Boxes), descriptionKey: 'reports.sections.lowStock', primaryKey: 'sku', metricKey: 'available_stock', secondaryKeys: ['product_name'], inverse: true, chartType: 'line' },
    { icon: markRaw(BadgeDollarSign), descriptionKey: 'reports.sections.revenue', primaryKey: 'product_name', metricKey: 'revenue', money: true, chartType: 'bar' },
    { icon: markRaw(CircleGauge), descriptionKey: 'reports.sections.slowMoving', primaryKey: 'sku', metricKey: 'sold_quantity', secondaryKeys: ['product_name', 'available_stock'], inverse: true, chartType: 'donut' },
  ],
  user: [
    { icon: markRaw(ShoppingBag), descriptionKey: 'reports.sections.userSales', primaryKey: 'user_name', metricKey: 'sales_count', chartType: 'bar' },
    { icon: markRaw(BadgeDollarSign), descriptionKey: 'reports.sections.userValue', primaryKey: 'user_name', metricKey: 'sales_value', money: true, chartType: 'donut' },
    { icon: markRaw(TrendingUp), descriptionKey: 'reports.sections.userUnits', primaryKey: 'user_name', metricKey: 'units_sold', chartType: 'line' },
    { icon: markRaw(UserRoundPlus), descriptionKey: 'reports.sections.userItems', primaryKey: 'user_name', metricKey: 'product_items_count', chartType: 'bar' },
    { icon: markRaw(ArrowRightLeft), descriptionKey: 'reports.sections.userTransfers', primaryKey: 'user_name', metricKey: 'transferred_quantity', secondaryKeys: ['transfers_count'], chartType: 'donut' },
  ],
  profitability: [],
  debt_aging: [],
}

const currentReport = computed(() => reports.value[activeTab.value])
const currentSections = computed(() => presentations[activeTab.value])
const currentTables = computed(() => currentReport.value?.report.tables ?? [])
const missingCostCount = computed(() => Number(
  currentReport.value?.report.cards.data.find((card) => card.key === 'lines_without_cost')?.value ?? 0,
))
const currentCards = computed(() => {
  const cards = currentReport.value?.report.cards.data ?? []
  if (activeTab.value !== 'profitability') return cards
  return cards.filter((card) => {
    if (card.key === 'lines_without_cost') return false
    if (['known_cost', 'known_gross_profit', 'sales_without_cost'].includes(card.key)) {
      return missingCostCount.value > 0 && card.value != null
    }
    return true
  })
})
const calculationNote = computed(() => ({
  product: 'reports.productCalculationNote',
  user: 'reports.userCalculationNote',
  profitability: 'reports.profitabilityCalculationNote',
  debt_aging: 'debtAging.reportNote',
})[activeTab.value])
const hasDateFilter = computed(() => Boolean(start.value || end.value))
const cardIcons: Record<string, Component> = {
  active_products: markRaw(PackageSearch),
  active_product_items: markRaw(PackageCheck),
  available_stock_total: markRaw(Warehouse),
  sales_revenue: markRaw(CircleDollarSign),
  active_users: markRaw(UserCheck),
  completed_sales: markRaw(ShoppingBag),
  sales_value: markRaw(CircleDollarSign),
  sold_units: markRaw(Boxes),
  net_sales: markRaw(CircleDollarSign),
  cost_of_goods_sold: markRaw(Boxes),
  gross_profit: markRaw(TrendingUp),
  operating_expenses: markRaw(CircleDollarSign),
  operating_result: markRaw(TrendingUp),
}

function isMoneyCard(key: string): boolean {
  return ['sales_revenue', 'sales_value', 'net_sales', 'cost_of_goods_sold', 'gross_profit', 'known_cost', 'known_gross_profit', 'sales_without_cost', 'operating_expenses', 'operating_result', 'stock_adjustment_value'].includes(key)
}

function formatCardValue(value: string | number | null, key: string): string {
  if (value == null) return t('reports.unavailable')
  const number = Number(value)
  return new Intl.NumberFormat(locale.value, isMoneyCard(key)
    ? { style: 'currency', currency: 'EGP' }
    : { maximumFractionDigits: 1 },
  ).format(Number.isFinite(number) ? number : 0)
}

async function loadReport(force = false): Promise<void> {
  const page = activeTab.value
  const currentRequest = ++requestNumber
  error.value = ''
  if (page === 'debt_aging' || (reports.value[page] && !force)) {
    loading.value = false
    return
  }
  loading.value = true

  try {
    const payload = await getReport({
      page,
      start: start.value || undefined,
      end: end.value || undefined,
    })
    if (currentRequest === requestNumber && page === activeTab.value) {
      if (!Array.isArray(payload.report?.cards?.data)) throw new Error('Invalid report cards')
      reports.value = { ...reports.value, [page]: payload }
    }
  } catch (requestError) {
    if (currentRequest === requestNumber) {
      error.value = requestError instanceof ApiError ? requestError.message : t('reports.loadError')
    }
  } finally {
    if (currentRequest === requestNumber) loading.value = false
  }
}

async function selectTab(tab: ReportPage): Promise<void> {
  activeTab.value = tab
  await syncQuery()
  await loadReport()
}

async function applyFilters(): Promise<void> {
  if (start.value && end.value && end.value < start.value) {
    error.value = t('reports.invalidPeriod')
    return
  }

  reports.value = {}
  await syncQuery()
  await loadReport(true)
}

async function clearFilters(): Promise<void> {
  start.value = ''
  end.value = ''
  await applyFilters()
}

async function syncQuery(): Promise<void> {
  await router.replace({
    query: {
      tab: activeTab.value === 'product' ? undefined : activeTab.value,
      start: start.value || undefined,
      end: end.value || undefined,
    },
  })
}

onMounted(() => loadReport())
</script>

<template>
  <PageHeader v-if="!embedded" :title="t('reports.title')" :description="t('reports.description')">
    <template #actions>
      <BaseButton v-if="activeTab !== 'debt_aging'" variant="outline" :loading="loading" @click="loadReport(true)">
        <RefreshCw class="size-4" />
        {{ t('actions.refresh') }}
      </BaseButton>
    </template>
  </PageHeader>

  <section class="mb-6 overflow-hidden rounded-[1.75rem] border border-white/70 bg-white shadow-[0_18px_55px_rgba(15,23,42,.09)]">
    <div class="flex overflow-x-auto border-b border-border bg-background/50 p-2" role="tablist" :aria-label="t('reports.tabsLabel')">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="relative flex min-w-40 flex-1 items-center justify-center gap-2 rounded-[var(--radius-md)] px-5 py-3 text-sm font-semibold transition"
        :class="activeTab === tab.key ? 'bg-surface text-primary shadow-sm ring-1 ring-border' : 'text-text-muted hover:bg-surface/60 hover:text-text'"
        type="button"
        role="tab"
        :aria-selected="activeTab === tab.key"
        @click="selectTab(tab.key)"
      >
        <component :is="tab.icon" class="size-4" />
        {{ t(tab.labelKey) }}
      </button>
    </div>

    <form v-if="activeTab !== 'debt_aging'" class="grid gap-4 p-5 md:grid-cols-[1fr_1fr_auto] md:items-end" @submit.prevent="applyFilters">
      <DateInput id="report-start" v-model="start" :label="t('reports.startDate')" />
      <DateInput id="report-end" v-model="end" :label="t('reports.endDate')" />
      <div class="flex flex-wrap gap-2">
        <BaseButton type="submit" :loading="loading">
          <CalendarRange class="size-4" />
          {{ t('reports.applyPeriod') }}
        </BaseButton>
        <BaseButton v-if="hasDateFilter" variant="ghost" @click="clearFilters">
          {{ t('actions.clear') }}
        </BaseButton>
      </div>
    </form>
  </section>

  <DebtAgingPanel v-if="activeTab === 'debt_aging'" />
  <div v-else-if="error" class="mb-6 flex flex-col gap-3 rounded-[var(--radius-lg)] border border-danger/25 bg-danger/5 p-4 text-sm text-danger sm:flex-row sm:items-center sm:justify-between">
    <span>{{ error }}</span>
    <BaseButton size="sm" variant="outline" @click="loadReport(true)">{{ t('actions.refresh') }}</BaseButton>
  </div>

  <LoadingState v-if="loading && !currentReport" />

  <template v-else-if="currentReport">
    <div class="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 class="text-xl font-bold text-text">{{ currentReport.report.title }}</h2>
        <p class="mt-1 text-sm text-text-muted">{{ hasDateFilter ? t('reports.filteredNote') : t('reports.allTimeNote') }}</p>
      </div>
      <p class="text-xs text-text-muted">{{ t('reports.lastUpdatedNow') }}</p>
    </div>

    <section class="mb-6 grid gap-3 sm:grid-cols-2" :class="activeTab === 'profitability' ? 'xl:grid-cols-3' : 'xl:grid-cols-4'">
      <article v-for="card in currentCards" :key="card.key" class="rounded-[var(--radius-lg)] border border-border bg-surface p-4 shadow-sm">
        <div class="flex items-center justify-between gap-3">
          <div class="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-primary">
            <component :is="cardIcons[card.key] ?? CircleGauge" class="size-5" />
          </div>
        </div>
        <p class="mt-4 text-sm text-text-muted">{{ card.label }}</p>
        <p class="mt-1 text-2xl font-bold tabular-nums text-text">{{ formatCardValue(card.value, card.key) }}</p>
      </article>
    </section>

    <div class="mb-5 flex items-start gap-3 rounded-[var(--radius-lg)] border border-secondary/25 bg-secondary-soft/50 p-4 text-sm leading-6 text-text-muted">
      <CircleGauge class="mt-0.5 size-5 shrink-0 text-secondary-hover" />
      <p>
        {{ t(calculationNote) }}
        <span v-if="currentCards.some((card) => card.key === 'operating_expenses')" class="mt-1 block">
          {{ t('reports.operatingCostsNote') }}
        </span>
        <span v-if="activeTab === 'profitability' && missingCostCount" class="mt-1 block">
          {{ t('reports.profitabilityMissingCostNote') }}
        </span>
      </p>
    </div>

    <section v-if="currentTables.length" class="grid gap-5 xl:grid-cols-2">
      <ReportRankingCard
        v-for="(table, index) in currentTables"
        :key="`${activeTab}-${table.title}`"
        :table="table"
        :icon="currentSections[index]?.icon ?? PackageSearch"
        :description="t(currentSections[index]?.descriptionKey ?? 'reports.sectionDescription')"
        :primary-key="currentSections[index]?.primaryKey ?? table.columns[0]?.key ?? ''"
        :metric-key="currentSections[index]?.metricKey ?? table.columns[table.columns.length - 1]?.key ?? ''"
        :secondary-keys="currentSections[index]?.secondaryKeys"
        :money="currentSections[index]?.money"
        :chart-type="currentSections[index]?.chartType ?? 'bar'"
        :accent="index"
        :class="index === currentTables.length - 1 && index % 2 === 0 ? 'xl:col-span-2' : ''"
      />
    </section>
  </template>
</template>
