<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ApiError } from '@/api/http'
import BaseBadge from '@/components/ui/BaseBadge.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import CrudShowButton from '@/components/ui/CrudShowButton.vue'
import DataTable from '@/components/ui/DataTable.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Pagination from '@/components/ui/Pagination.vue'
import { usePermissions } from '@/composables/usePermissions'
import { useToastStore } from '@/stores/toast'
import type { Paginated } from '@/types/api'
import StockCountCreateDialog from '../components/StockCountCreateDialog.vue'
import { listCounts, type StockCount } from '../stockCounts'

const { t, locale } = useI18n()
const router = useRouter()
const toast = useToastStore()
const { can } = usePermissions()
const data = ref<Paginated<StockCount>>()
const loading = ref(false)
const createOpen = ref(false)
const label = (key: string) => t('stockCounts.' + key)
const columns = computed(() => [
  { key: 'id', label: t('table.id') }, { key: 'warehouse', label: label('warehouse') },
  { key: 'scope', label: label('scope') }, { key: 'status', label: t('table.status') },
  { key: 'snapshot_at', label: label('snapshot') }, { key: 'actions', label: t('table.actions') },
])

async function load(page = 1) {
  if (loading.value) return
  loading.value = true
  try {
    data.value = await listCounts(page)
  } catch (error) {
    toast.error(error instanceof ApiError ? error.message : label('error'))
  } finally {
    loading.value = false
  }
}

function open(id: number) {
  createOpen.value = false
  void router.push({ name: 'stock-counts.show', params: { id } })
}

onMounted(() => load())
</script>

<template>
  <PageHeader :title="label('title')">
    <template #actions>
      <BaseButton variant="outline" :loading="loading" @click="load(data?.current_page)">{{ t('actions.refresh') }}</BaseButton>
      <BaseButton v-if="can('create-stock-count')" @click="createOpen = true">{{ label('newCount') }}</BaseButton>
    </template>
  </PageHeader>
  <DataTable v-if="data || loading" :columns="columns" :rows="data?.data ?? []" :loading="loading" :empty-title="label('noPage')">
    <template #cell-scope="{ row }">{{ label(row.scope) }}</template>
    <template #cell-status="{ row }"><BaseBadge :variant="row.status === 'approved' ? 'success' : row.status === 'submitted' ? 'warning' : 'neutral'">{{ label(row.status) }}</BaseBadge></template>
    <template #cell-snapshot_at="{ row }">{{ new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(row.snapshot_at)) }}</template>
    <template #cell-actions="{ row }"><CrudShowButton @click="open(row.id)" /></template>
  </DataTable>
  <Pagination v-if="data?.total" :meta="data" @change="load" />
  <StockCountCreateDialog :open="createOpen" @close="createOpen = false" @created="open" />
</template>
