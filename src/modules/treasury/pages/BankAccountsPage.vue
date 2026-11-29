<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import ActiveStatusSwitch from '@/components/ui/ActiveStatusSwitch.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import CrudShowButton from '@/components/ui/CrudShowButton.vue'
import DataTable from '@/components/ui/DataTable.vue'
import MoneyDisplay from '@/components/ui/MoneyDisplay.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Pagination from '@/components/ui/Pagination.vue'
import { useCrudList } from '@/composables/useCrudList'
import { useToastStore } from '@/stores/toast'
import { listBankAccounts, updateBankAccountActive, type BankAccount } from '../bank'

const { t, locale } = useI18n()
const router = useRouter()
const toast = useToastStore()
const list = useCrudList<BankAccount>({ perPage: 10, list: ({ page, per_page }) => listBankAccounts(page, per_page) })
const failed = ref(false)
const columns = computed(() => [
  { key: 'name', label: t('bank.name') }, { key: 'branch_name', label: t('crud.branch') },
  { key: 'balance', label: t('bank.balance') }, { key: 'is_active', label: t('table.status') },
  { key: 'actions', label: t('table.actions') },
])

async function load(page = list.page.value) {
  failed.value = false
  list.page.value = page
  try {
    await list.load()
  } catch (error) {
    failed.value = true
    toast.error(error instanceof Error ? error.message : t('bank.failed'))
  }
}

watch(locale, () => void load(), { immediate: true })
</script>

<template>
  <PageHeader :title="t('bank.accounts')">
    <template #actions>
      <BaseButton variant="outline" :loading="list.loading.value" @click="load()">{{ t('actions.refresh') }}</BaseButton>
      <BaseButton :to="{ name: 'bank-accounts.create' }">{{ t('bank.newAccount') }}</BaseButton>
    </template>
  </PageHeader>
  <DataTable v-if="!failed" :rows="list.rows.value" :columns="columns" :loading="list.loading.value">
    <template #cell-branch_name="{ row }">{{ row.branch_name ?? t('bank.sharedAccount') }}</template>
    <template #cell-balance="{ row }"><MoneyDisplay :value="row.balance" :currency="row.currency" /></template>
    <template #cell-is_active="{ row }">
      <ActiveStatusSwitch :row="row" can-toggle :toggle="async (id) => { await updateBankAccountActive(id, row.is_active) }" />
    </template>
    <template #cell-actions="{ row }">
      <CrudShowButton @click="router.push({ name: 'bank-accounts.show', params: { id: row.id } })" />
    </template>
  </DataTable>
  <Pagination v-if="list.pageData.value && !failed" :meta="list.pageData.value" @change="load" />
</template>
