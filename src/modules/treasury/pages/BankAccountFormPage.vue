<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ApiError } from '@/api/http'
import BaseSelect from '@/components/forms/BaseSelect.vue'
import FormInput from '@/components/forms/FormInput.vue'
import BaseButton from '@/components/ui/BaseButton.vue'
import FormPageLayout from '@/components/ui/FormPageLayout.vue'
import { useToastStore } from '@/stores/toast'
import { listBranches } from '@/modules/inventory/api'
import type { Branch } from '@/modules/inventory/types'
import { createBankAccount, type BankAccountInput } from '../bank'

const { t, locale } = useI18n()
const router = useRouter()
const toast = useToastStore()
const branches = ref<Branch[]>([])
const loading = ref(false)
const saving = ref(false)
const errors = ref<Record<string, string[]>>({})
const form = reactive<BankAccountInput>({ name: '', branch_id: null, opening_balance: '0.00' })
const options = computed(() => branches.value.map(branch => ({ label: branch.name, value: branch.id })))

async function loadBranches() {
  loading.value = true
  try {
    const result = await listBranches({ per_page: -1, is_active: true })
    branches.value = Array.isArray(result) ? result : result.data
  } catch (error) {
    toast.error(error instanceof Error ? error.message : t('bank.failed'))
  } finally {
    loading.value = false
  }
}

async function save() {
  if (saving.value) return
  saving.value = true
  errors.value = {}
  try {
    const account = await createBankAccount(form)
    toast.success(t('bank.saved'))
    await router.push({ name: 'bank-accounts.show', params: { id: account.id } })
  } catch (error) {
    if (error instanceof ApiError) errors.value = error.errors ?? {}
    if (!Object.keys(errors.value).length) toast.error(error instanceof Error ? error.message : t('bank.failed'))
  } finally {
    saving.value = false
  }
}

watch(locale, loadBranches, { immediate: true })
</script>

<template>
  <FormPageLayout :title="t('bank.newAccount')" @submit="save">
    <fieldset class="grid gap-4 md:grid-cols-2" :disabled="saving">
      <FormInput id="bank-name" v-model="form.name" :label="t('bank.name')" :error="errors.name?.[0]" maxlength="150" required />
      <BaseSelect id="bank-branch" v-model="form.branch_id" :label="t('crud.branch')" :placeholder="t('bank.sharedAccount')"
        :help="t('bank.chooseBranch')" :options="options" :error="errors.branch_id?.[0]" :loading="loading" searchable clearable />
      <FormInput id="bank-opening" v-model="form.opening_balance" :label="t('bank.opening')" type="number" min="0"
        step="0.01" :error="errors.opening_balance?.[0]" required />
    </fieldset>
    <template #actions>
      <BaseButton variant="outline" :to="{ name: 'bank-accounts.index' }">{{ t('actions.cancel') }}</BaseButton>
      <BaseButton type="submit" :loading="saving">{{ t('actions.save') }}</BaseButton>
    </template>
  </FormPageLayout>
</template>
