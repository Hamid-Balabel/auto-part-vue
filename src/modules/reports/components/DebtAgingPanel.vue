<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import BaseSelect from "@/components/forms/BaseSelect.vue";
import DateInput from "@/components/forms/DateInput.vue";
import BaseButton from "@/components/ui/BaseButton.vue";
import DataTable from "@/components/ui/DataTable.vue";
import MoneyDisplay from "@/components/ui/MoneyDisplay.vue";
import Pagination from "@/components/ui/Pagination.vue";
import { listBranches, listParties } from "@/modules/inventory/api";
import type { Branch, Party } from "@/modules/inventory/types";
import { usePermissions } from "@/composables/usePermissions";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toast";
import { getReport } from "../api";
import type { ReportPayload, ReportRow } from "../types";

const { t } = useI18n();
const { can } = usePermissions();
const auth = useAuthStore();
const toast = useToastStore();
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    dateStyle: "short",
  }).format(new Date());
const initial = () => ({
  as_of: today(),
  branch_id: null as number | null,
  party_id: null as number | null,
  debt_side: "" as "" | "receivable" | "payable",
  bucket: "",
});
const form = reactive(initial());
const applied = ref(initial());
const report = ref<ReportPayload>();
const branches = ref<Branch[]>([]);
const parties = ref<Party[]>([]);
const loading = ref(false);
let requestId = 0;

const buckets = [
  "not_due",
  "days_1_30",
  "days_31_60",
  "days_61_90",
  "days_over_90",
  "no_due_date",
];
const key = (value: string) => t(`debtAging.${value}`);
const options = (values: string[]) =>
  values.map((value) => ({ value, label: key(value) }));
const grouped = computed(() => !applied.value.party_id);
const table = computed(
  () => report.value?.report.tables?.[grouped.value ? 0 : 1],
);
const columns = computed(() =>
  (grouped.value
    ? ["party_name", "source_type", ...buckets, "outstanding_amount"]
    : [
        "party_name",
        "source_type",
        "invoice_no",
        "due_date",
        "bucket",
        "outstanding_amount",
      ]
  ).map((value) => ({ key: value, label: key(value) })),
);

function invoiceLink(row: ReportRow) {
  const sale = row.source_type === "order";
  const name = sale ? "orders.show" : "purchases.show";
  const allowed = sale
    ? can(["view-all-order", "view-own-order"])
    : can("read-purchase") && can(["view-all-purchase", "view-own-purchase"]);
  if (!allowed) return;
  if ("canAccessRoute" in auth && typeof auth.canAccessRoute === "function" && !auth.canAccessRoute(name)) return;
  return { name, params: { id: Number(row.source_id) } };
}
async function load(page = 1) {
  const id = ++requestId;
  loading.value = true;
  report.value = undefined;
  try {
    const query = applied.value;
    const result = await getReport({
      page: "debt_aging",
      as_of: query.as_of,
      branch_id: query.branch_id ?? undefined,
      party_id: query.party_id ?? undefined,
      debt_side: query.debt_side || undefined,
      bucket: query.bucket || undefined,
      debt_page: page,
    });
    if (id === requestId) report.value = result;
  } catch (cause) {
    if (id === requestId)
      toast.error(
        cause instanceof Error ? cause.message : t("reports.loadError"),
      );
  } finally {
    if (id === requestId) loading.value = false;
  }
}
function apply() {
  applied.value = { ...form };
  void load();
}
function openParty(row: ReportRow) {
  form.party_id = Number(row.party_id);
  form.debt_side = row.source_type === "order" ? "receivable" : "payable";
  apply();
}
onMounted(async () => {
  void load();
  const [branchRows, partyRows] = await Promise.allSettled([
    can("read-branch") ? listBranches({ per_page: -1 }) : Promise.resolve([]),
    can("read-party") ? listParties({ per_page: -1 }) : Promise.resolve([]),
  ]);
  if (branchRows.status === "fulfilled")
    branches.value = Array.isArray(branchRows.value)
      ? branchRows.value
      : branchRows.value.data;
  if (partyRows.status === "fulfilled")
    parties.value = Array.isArray(partyRows.value)
      ? partyRows.value
      : partyRows.value.data;
});
</script>

<template>
  <form
    class="panel mb-5 grid gap-3 p-4 md:grid-cols-3 xl:grid-cols-5"
    @submit.prevent="apply"
  >
    <DateInput
      id="debt-as-of"
      v-model="form.as_of"
      :label="key('asOf')"
      :max="today()"
      required
    />
    <BaseSelect
      id="debt-branch"
      v-model="form.branch_id"
      :label="key('branch')"
      :options="
        branches.map((branch) => ({ value: branch.id, label: branch.name }))
      "
      clearable
      searchable
    />
    <BaseSelect
      id="debt-party"
      v-model="form.party_id"
      :label="key('party_name')"
      :options="
        parties.map((party) => ({ value: party.id, label: party.name }))
      "
      clearable
      searchable
    />
    <BaseSelect
      id="debt-side"
      v-model="form.debt_side"
      :label="key('source_type')"
      :options="options(['receivable', 'payable'])"
      clearable
    />
    <BaseSelect
      id="debt-bucket"
      v-model="form.bucket"
      :label="key('bucket')"
      :options="options(buckets)"
      clearable
    />
    <div class="flex gap-2 md:col-span-full">
      <BaseButton type="submit" :loading="loading">{{
        t("reports.applyPeriod")
      }}</BaseButton>
      <BaseButton
        variant="outline"
        type="button"
        @click="
          Object.assign(form, initial());
          apply();
        "
        >{{ t("actions.clear") }}</BaseButton
      >
    </div>
  </form>
  <div v-if="report" class="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    <article
      v-for="card in report.report.cards.data"
      :key="card.key"
      class="panel p-4"
    >
      <p class="mb-1 text-sm text-text-muted">{{ card.label }}</p>
      <MoneyDisplay currency="EGP" :value="card.value" />
    </article>
  </div>
  <p class="mb-4 text-sm text-text-muted">{{ key("reportNote") }}</p>
  <DataTable
    v-if="loading || report"
    :columns="columns"
    :rows="table?.data ?? []"
    :loading="loading"
    :empty-title="key('empty')"
  >
    <template #cell-party_name="{ row }">
      <BaseButton v-if="grouped" variant="link" @click="openParty(row)">{{
        row.party_name
      }}</BaseButton>
      <span v-else>{{ row.party_name }}</span>
    </template>
    <template #cell-source_type="{ row }">{{
      key(row.source_type === "order" ? "receivable" : "payable")
    }}</template>
    <template #cell-invoice_no="{ row }">
      <BaseButton
        v-if="invoiceLink(row)"
        variant="link"
        :to="invoiceLink(row)"
        >{{ row.invoice_no || "#" + row.source_id }}</BaseButton
      >
      <span v-else>{{ row.invoice_no || "#" + row.source_id }}</span>
    </template>
    <template #cell-due_date="{ row }">{{ row.due_date || "—" }}</template>
    <template #cell-bucket="{ row }">{{ key(String(row.bucket)) }}</template>
    <template #cell-outstanding_amount="{ row }"
      ><MoneyDisplay currency="EGP" :value="row.outstanding_amount"
    /></template>
    <template
      v-for="bucket in buckets"
      #[`cell-${bucket}`]="{ row }"
      :key="bucket"
    >
      <MoneyDisplay currency="EGP" :value="row[bucket]" />
    </template>
  </DataTable>
  <Pagination
    v-if="table?.pagination"
    :meta="table.pagination"
    @change="load"
  />
  <BaseButton v-if="!loading && !report" variant="outline" @click="load()">{{
    t("actions.refresh")
  }}</BaseButton>
</template>
