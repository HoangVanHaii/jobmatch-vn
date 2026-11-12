<script setup lang="ts">
import { computed, markRaw } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import dayjs from 'dayjs';
import { Package, ArrowLeft } from 'lucide-vue-next';
import type { Plan } from '@/types/plan';
import type { SubscriptionHistoryItem, SubscriptionStatus } from '@/types/billing';
import type { PickerUser } from '@/types/adminSubscription';
import {
  avatarColor,
  priceOrFree,
  cycleText,
  formatFullVnd,
  formatRevenue,
} from '@/utils/format';
import { ROLE_META } from '@/constants/subscription';

const props = withDefaults(
  defineProps<{
    viewMode: 'plan' | 'user';
    selectedPlan: Plan | null;
    selectedUser: PickerUser | null;
    entitySubs: SubscriptionHistoryItem[];
    loading?: boolean;
  }>(),
  {
    loading: false,
  },
);

const emit = defineEmits<{
  (e: 'back'): void;
  (e: 'to-all'): void;
}>();

const apexchart = markRaw(VueApexCharts);

const entityStats = computed(() => {
  const s = {
    total: props.entitySubs.length,
    active: 0,
    pending: 0,
    expired: 0,
    cancelled: 0,
    totalRevenue: 0,
  };
  for (const row of props.entitySubs) {
    if (row.status in s) s[row.status as SubscriptionStatus] += 1;
    if (row.status !== 'pending' && row.status !== 'cancelled') {
      s.totalRevenue += Number(row.priceVnd);
    }
  }
  return s;
});

const ENTITY_MONTHS = 6;
const entityChartCategories = computed(() =>
  Array.from({ length: ENTITY_MONTHS }, (_, i) =>
    dayjs().subtract(ENTITY_MONTHS - 1 - i, 'month').format('MM/YYYY'),
  ),
);

const entityChartSeries = computed(() => {
  const buckets = Array<number>(ENTITY_MONTHS).fill(0);
  for (const s of props.entitySubs) {
    if (s.status === 'pending' || s.status === 'cancelled') continue;
    const idx = ENTITY_MONTHS - 1 - dayjs().diff(dayjs(s.startedAt), 'month');
    if (idx >= 0 && idx < ENTITY_MONTHS) buckets[idx] += Number(s.priceVnd);
  }
  return [{ name: 'Giá trị đăng ký', data: buckets }];
});

const entityChartOptions = computed(() => ({
  chart: {
    type: 'bar' as const,
    toolbar: { show: false },
    zoom: { enabled: false },
    fontFamily: 'inherit',
    animations: {
      enabled: true,
      easing: 'easeinout',
      speed: 750,
    },
  },
  colors: ['#2a78d6'],
  dataLabels: { enabled: false },
  plotOptions: {
    bar: {
      borderRadius: 6,
      columnWidth: '42%',
    },
  },
  xaxis: {
    categories: entityChartCategories.value,
    axisBorder: { show: false },
    axisTicks: { show: false },
    labels: { style: { colors: '#64748b', fontSize: '11.5px', fontWeight: 500 } },
  },
  yaxis: {
    tickAmount: 3,
    labels: {
      formatter: (v: number) => formatRevenue(v),
      style: { colors: '#94a3b8', fontSize: '11px' },
    },
  },
  grid: {
    borderColor: '#f1f5f9',
    strokeDashArray: 4,
    padding: { top: -6, bottom: -4, left: 4, right: 8 },
    xaxis: { lines: { show: false } },
  },
  tooltip: {
    custom: ({
      series,
      seriesIndex,
      dataPointIndex,
    }: {
      series: number[][];
      seriesIndex: number;
      dataPointIndex: number;
    }) => {
      const val = series[seriesIndex]?.[dataPointIndex] ?? 0;
      const cat = entityChartCategories.value[dataPointIndex] ?? '';
      return `<div class="trend-tooltip-pill"><span class="trend-tooltip-month">${cat}</span><span class="trend-tooltip-sep">·</span><span>${formatFullVnd(Number(val))}</span></div>`;
    },
  },
}));
</script>

<template>
  <div class="rounded-2xl border border-blue-100 bg-gradient-to-br from-[#f8fbff] to-white p-4 sm:p-5">
    <!-- Thanh thông tin Thực thể đang chọn + nút Đổi / Quay lại -->
    <div class="flex flex-col gap-3 border-b border-blue-100/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex items-center gap-3.5 min-w-0">
        <!-- Đang chọn Gói -->
        <template v-if="viewMode === 'plan' && selectedPlan">
          <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2a78d6] text-white shadow-sm">
            <Package class="h-5 w-5" />
          </span>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="truncate text-base font-bold text-[#17243a]">
                {{ selectedPlan.name }}
              </h3>
              <span class="rounded bg-blue-100/80 px-2 py-0.5 text-[10.5px] font-bold uppercase text-[#1d4ed8]">
                {{ selectedPlan.code }}
              </span>
            </div>
            <p class="mt-0.5 text-xs text-[#536a8d]">
              Giá gói: <strong>{{ priceOrFree(selectedPlan.priceVnd) }}</strong> · Chu kỳ {{ cycleText(selectedPlan.durationDays) }}
            </p>
          </div>
        </template>

        <!-- Đang chọn User -->
        <template v-else-if="viewMode === 'user' && selectedUser">
          <img
            v-if="selectedUser.avatarUrl"
            :src="selectedUser.avatarUrl"
            :alt="selectedUser.fullName ?? 'user'"
            class="h-11 w-11 shrink-0 rounded-xl object-cover shadow-sm"
          />
          <span
            v-else
            class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white shadow-sm"
            :style="{ background: avatarColor(selectedUser.email ?? selectedUser.id) }"
          >
            {{ (selectedUser.fullName ?? selectedUser.email ?? 'U').slice(0, 1).toUpperCase() }}
          </span>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="truncate text-base font-bold text-[#17243a]">
                {{ selectedUser.fullName ?? 'Không tên' }}
              </h3>
              <span
                class="rounded-full border px-2 py-0.5 text-[10.5px] font-semibold"
                :class="ROLE_META[selectedUser.role]?.cls"
              >
                {{ ROLE_META[selectedUser.role]?.label }}
              </span>
            </div>
            <p class="mt-0.5 truncate text-xs text-[#536a8d]">
              {{ selectedUser.email ?? selectedUser.id }}
            </p>
          </div>
        </template>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-[#536a8d] transition hover:border-[#2a78d6] hover:text-[#2a78d6]"
          @click="emit('back')"
        >
          <ArrowLeft class="h-3.5 w-3.5" />
          {{ viewMode === 'plan' ? 'Chọn gói khác' : 'Chọn người dùng khác' }}
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-[#536a8d] transition hover:bg-slate-50"
          @click="emit('to-all')"
        >
          Về tất cả đơn
        </button>
      </div>
    </div>

    <!-- Grid: Cột trái = Chỉ số KPI của Gói/User · Cột phải = Biểu đồ cột 6 tháng -->
    <div class="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
      <div class="space-y-3 lg:col-span-5">
        <div class="rounded-xl border border-blue-100 bg-white p-3.5">
          <p class="text-xs font-medium text-[#8298b8]">
            {{ viewMode === 'plan' ? 'Tổng doanh thu gói này (đơn hợp lệ)' : 'Tổng chi tiêu của người dùng này' }}
          </p>
          <p class="mt-1 text-2xl font-bold tabular-nums text-[#0b1533]">
            {{ formatFullVnd(entityStats.totalRevenue) }}
          </p>
          <p class="mt-0.5 text-[11px] text-[#8298b8]">
            Tổng cộng <strong>{{ entityStats.total }}</strong> lượt đăng ký
          </p>
        </div>

        <div class="grid grid-cols-4 gap-2 text-center">
          <div class="rounded-xl border border-emerald-100 bg-white p-2.5">
            <p class="text-[10.5px] font-medium text-emerald-700">Đang chạy</p>
            <p class="mt-0.5 text-base font-bold tabular-nums text-emerald-700">
              {{ entityStats.active }}
            </p>
          </div>
          <div class="rounded-xl border border-amber-100 bg-white p-2.5">
            <p class="text-[10.5px] font-medium text-amber-700">Chờ xử lý</p>
            <p class="mt-0.5 text-base font-bold tabular-nums text-amber-600">
              {{ entityStats.pending }}
            </p>
          </div>
          <div class="rounded-xl border border-gray-200 bg-white p-2.5">
            <p class="text-[10.5px] font-medium text-slate-600">Hết hạn</p>
            <p class="mt-0.5 text-base font-bold tabular-nums text-slate-700">
              {{ entityStats.expired }}
            </p>
          </div>
          <div class="rounded-xl border border-red-100 bg-white p-2.5">
            <p class="text-[10.5px] font-medium text-red-600">Đã huỷ</p>
            <p class="mt-0.5 text-base font-bold tabular-nums text-red-600">
              {{ entityStats.cancelled }}
            </p>
          </div>
        </div>
      </div>

      <div class="rounded-xl border border-blue-100 bg-white p-3.5 lg:col-span-7">
        <div class="mb-1 flex items-center justify-between">
          <p class="text-xs font-semibold text-[#17243a]">
            {{ viewMode === 'plan' ? 'Doanh thu gói theo tháng (6 tháng gần nhất)' : 'Giá trị đăng ký theo tháng (6 tháng gần nhất)' }}
          </p>
          <span class="text-[11px] text-[#8298b8]">Đơn vị: VNĐ</span>
        </div>
        <div class="trend-chart-wrap -mx-2">
          <apexchart
            type="bar"
            height="170"
            :options="entityChartOptions"
            :series="entityChartSeries"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.trend-chart-wrap :deep(.apexcharts-canvas),
.trend-chart-wrap :deep(.apexcharts-svg) {
  overflow: visible !important;
}

.trend-chart-wrap :deep(.apexcharts-tooltip) {
  background: transparent !important;
  border: none !important;
  box-shadow: none !important;
  overflow: visible !important;
  pointer-events: none !important;
  transform: translateY(-34px);
}

.trend-chart-wrap :deep(.trend-tooltip-pill) {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 9999px;
  background: rgba(15, 23, 42, 0.92);
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.2;
  white-space: nowrap;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.18);
  backdrop-filter: blur(4px);
}

.trend-chart-wrap :deep(.trend-tooltip-month) {
  color: #93c5fd;
  font-weight: 500;
}

.trend-chart-wrap :deep(.trend-tooltip-sep) {
  color: rgba(255, 255, 255, 0.45);
}
</style>
