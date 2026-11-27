<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { PaginationMeta } from "@/types/api";
import BaseButton from "./BaseButton.vue";

const props = defineProps<{
  meta: PaginationMeta;
}>();

const emit = defineEmits<{
  change: [page: number];
}>();

const { t } = useI18n();
const pageCount = computed(() => Math.max(1, props.meta.last_page));
const pages = computed(() => {
  const start = Math.max(
    1,
    Math.min(props.meta.current_page - 2, pageCount.value - 4),
  );
  const end = Math.min(pageCount.value, start + 4);
  const result: (number | "…")[] = [];
  if (start > 1) result.push(1);
  if (start > 2) result.push("…");
  for (let page = start; page <= end; page++) result.push(page);
  if (end < pageCount.value - 1) result.push("…");
  if (end < pageCount.value) result.push(pageCount.value);
  return result;
});

function changePage(page: number) {
  if (
    Number.isInteger(page) &&
    page >= 1 &&
    page <= pageCount.value &&
    page !== props.meta.current_page
  )
    emit("change", page);
}
</script>

<template>
  <div
    class="mt-4 flex flex-col gap-3 rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 text-sm shadow-sm lg:flex-row lg:items-center lg:justify-between"
    data-testid="pagination"
  >
    <p class="text-text-muted">
      {{
        t("table.showing", {
          from: meta.from ?? 0,
          to: meta.to ?? 0,
          total: meta.total,
        })
      }}
    </p>
    <div class="flex min-w-0 flex-col gap-2">
      <p class="text-text-muted lg:text-end" aria-live="polite">
        {{ t("table.page", { current: meta.current_page, last: pageCount }) }}
      </p>
      <nav
        class="flex flex-wrap items-center gap-2"
        :aria-label="t('table.pagination')"
      >
        <BaseButton
          variant="outline"
          size="sm"
          :disabled="meta.current_page <= 1"
          data-testid="pagination-previous"
          @click="changePage(Math.min(meta.current_page - 1, pageCount))"
        >
          {{ t("actions.previous") }}
        </BaseButton>
        <template v-for="(page, index) in pages" :key="`${page}-${index}`">
          <BaseButton
            v-if="typeof page === 'number'"
            :variant="page === meta.current_page ? 'primary' : 'outline'"
            size="sm"
            class="min-w-10"
            :aria-current="page === meta.current_page ? 'page' : undefined"
            :aria-label="t('table.goToPage', { page })"
            :data-testid="`pagination-page-${page}`"
            @click="changePage(page)"
            >{{ page }}</BaseButton
          >
          <span v-else class="px-1 text-text-muted" aria-hidden="true">{{
            page
          }}</span>
        </template>
        <BaseButton
          variant="outline"
          size="sm"
          :disabled="meta.current_page >= pageCount"
          data-testid="pagination-next"
          @click="changePage(meta.current_page + 1)"
        >
          {{ t("actions.next") }}
        </BaseButton>
      </nav>
    </div>
  </div>
</template>
