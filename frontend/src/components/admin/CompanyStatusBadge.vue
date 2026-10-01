<script setup lang="ts">
/**
 * CompanyStatusBadge — Badge cho company status.
 *   active  → emerald (đang hoạt động)
 *   banned  → red    (bị cấm)
 *   removed → gray   (đã xóa)
 */
import type { CompanyStatus } from '@/types/company';

const props = defineProps<{ status: CompanyStatus | string }>();

const labelMap: Record<string, string> = {
  active: 'Hoạt động',
  banned: 'Bị cấm',
  removed: 'Đã xóa',
};

const dotMap: Record<string, string> = {
  active: 'bg-emerald-500',
  banned: 'bg-red-500',
  removed: 'bg-gray-400',
};

const badgeMap: Record<string, string> = {
  active: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
  banned: 'bg-red-50 text-red-700 ring-red-200/70',
  removed: 'bg-gray-100 text-gray-600 ring-gray-200/70',
};
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset whitespace-nowrap"
    :class="badgeMap[props.status] ?? 'bg-gray-100 text-gray-600 ring-gray-200/70'"
  >
    <span
      class="h-1.5 w-1.5 rounded-full"
      :class="dotMap[props.status] ?? 'bg-gray-400'"
    />
    {{ labelMap[props.status] ?? props.status }}
  </span>
</template>

