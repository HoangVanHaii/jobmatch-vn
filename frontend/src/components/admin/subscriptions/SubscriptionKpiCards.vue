<script setup lang="ts">
import { computed, markRaw } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import dayjs from 'dayjs';
import {
  Wallet,
  TrendingUp,
  ShoppingBag,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-vue-next';
import type { SubscriptionHistoryItem } from '@/types/billing';
import type { PlanSlice } from '@/types/adminSubscription';
import {
  formatFullVnd,
  formatRevenue,
  formatPlanLabel,
} from '@/utils/format';

const props = withDefaults(
  defineProps<{
    subs: SubscriptionHistoryItem[];
    totalAllSubs: number;
    rangeMonths?: number;
    animProgress?: number;
    barsReady?: boolean;
  }>(),
  {
    rangeMonths: 6,
    animProgress: 1,
    barsReady: true,
  },
);

const emit = defineEmits<{
  (e: 'drilldown-plan', planId: string): void;
}>();

const apexchart = markRaw(VueApexCharts);

const animInt = (target: number): number => Math.round(target * props.animProgress);

// ============================================================================
// KPI 1 — Giá trị định kỳ (Active)
// ============================================================================
const PALETTE = ['#2563eb', '#f97316', '#10b981', '#8b5cf6', '#06b6d4'];

const activeSubs = computed(() => props.subs.filter((s) => s.status === 'active'));
const activeValue = computed(() =>
  activeSubs.value.reduce((sum, s) => sum + Number(s.priceVnd), 0),
);

const breakdown = computed<PlanSlice[]>(() => {
  const map = new Map<
    string,
    { planId: string; code: string; name: string; displayName: string; count: number; value: number }
  >();
  for (const s of activeSubs.value) {
    const cur = map.get(s.planCode) ?? {
      planId: s.planId,
      code: s.planCode,
      name: s.planName,
      displayName: formatPlanLabel(s.planName, s.planCode, s.planDurationDays),
      count: 0,
      value: 0,
    };
    cur.count += 1;
    cur.value += Number(s.priceVnd);
    map.set(s.planCode, cur);
  }
  const list = [...map.values()].sort((a, b) => b.value - a.value || b.count - a.count);
  const totalVal = activeValue.value;
  const totalCnt = activeSubs.value.length;
  return list.map((it, i) => ({
    ...it,
    pct:
      totalVal > 0
        ? Math.round((it.value / totalVal) * 100)
        : totalCnt > 0
          ? Math.round((it.count / totalCnt) * 100)
          : 0,
    color: PALETTE[i % PALETTE.length],
  }));
});

const kpi1DisplaySlices = computed<PlanSlice[]>(() => {
  if (breakdown.value.length <= 4) return breakdown.value;
  const top3 = breakdown.value.slice(0, 3);
  const rest = breakdown.value.slice(3);
  const restValue = rest.reduce((s, x) => s + x.value, 0);
  const restCount = rest.reduce((s, x) => s + x.count, 0);
  const top3PctSum = top3.reduce((s, x) => s + x.pct, 0);
  return [
    ...top3,
    {
      planId: rest[0]?.planId ?? '',
      code: 'OTHER',
      name: `Khác (${rest.length} gói)`,
      displayName: `Khác (${rest.length} gói)`,
      count: restCount,
      value: restValue,
      pct: Math.max(0, 100 - top3PctSum),
      color: '#94a3b8',
    },
  ];
});

// ============================================================================
// KPI 2 — Doanh thu đăng ký (Area chart)
// ============================================================================
const rangeLabel = computed(() => `${props.rangeMonths} tháng qua`);

/**
 * Tạo bảng tra cứu tháng lịch → index bucket.
 * Dùng key 'YYYY-MM' thay vì dayjs().diff() để tránh lỗi làm tròn ngày.
 *
 * Ví dụ: rangeMonths = 6, hôm nay là 19/10/2026
 *   → { '2026-05': 0, '2026-06': 1, ..., '2026-10': 5 }
 */
const monthIndexMap = computed(() => {
  const n = props.rangeMonths;
  const map = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = dayjs().subtract(n - 1 - i, 'month').format('YYYY-MM');
    map.set(key, i);
  }
  return map;
});

const trendCategories = computed(() =>
  Array.from({ length: props.rangeMonths }, (_, i) =>
    dayjs().subtract(props.rangeMonths - 1 - i, 'month').format('MM/YYYY'),
  ),
);

const trendBuckets = computed(() => {
  const n = props.rangeMonths;
  const arr = Array<number>(n).fill(0);
  const idxMap = monthIndexMap.value;
  for (const s of props.subs) {
    if (!s.paidAt) continue;
    const key = dayjs(s.paidAt).format('YYYY-MM');
    const idx = idxMap.get(key);
    if (idx !== undefined) arr[idx] += Number(s.paidAmountVnd ?? 0);
  }
  return arr;
});

const trendTotal = computed(() => trendBuckets.value.reduce((a, b) => a + b, 0));

const trendDelta = computed<number | null>(() => {
  const b = trendBuckets.value;
  if (b.length < 2) return null;
  const prev = b[b.length - 2];
  const cur = b[b.length - 1];
  if (prev === 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
});

const trendSeries = computed(() => [
  { name: 'Doanh thu thực nhận', data: trendBuckets.value },
]);

const trendOptions = computed(() => ({
  chart: {
    type: 'area' as const,
    toolbar: { show: false },
    zoom: { enabled: false },
    fontFamily: 'inherit',
    sparkline: { enabled: false },
    animations: {
      enabled: true,
      easing: 'easeinout',
      speed: 950,
      animateGradually: { enabled: true, delay: 120 },
      dynamicAnimation: { enabled: true, speed: 600 },
    },
  },
  colors: ['#2a78d6'],
  dataLabels: { enabled: false },
  stroke: { curve: 'smooth' as const, width: 2.5 },
  markers: {
    size: 4,
    colors: ['#ffffff'],
    strokeColors: '#2a78d6',
    strokeWidth: 2.5,
    hover: { size: 6.5 },
  },
  fill: {
    type: 'gradient',
    gradient: { shadeIntensity: 1, opacityFrom: 0.28, opacityTo: 0.02, stops: [0, 100] },
  },
  xaxis: {
    categories: trendCategories.value,
    axisBorder: { show: false },
    axisTicks: { show: false },
    crosshairs: {
      show: true,
      width: 1,
      position: 'back' as const,
      stroke: { color: '#2a78d6', width: 1, dashArray: 3 },
    },
    tooltip: { enabled: false },
    labels: { style: { colors: '#94a3b8', fontSize: '11px' } },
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
    padding: { top: 6, bottom: -4, left: 4, right: 8 },
    xaxis: { lines: { show: false } },
  },
  tooltip: {
    shared: true,
    intersect: false,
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
      const cat = trendCategories.value[dataPointIndex] ?? '';
      return `<div class="trend-tooltip-pill"><span class="trend-tooltip-month">${cat}</span><span class="trend-tooltip-sep">·</span><span>${formatFullVnd(Number(val))}</span></div>`;
    },
  },
}));

// ============================================================================
// KPI 3 — Người dùng có gói & 4 trạng thái
// ============================================================================
const activeUsers = computed(
  () => new Set(activeSubs.value.map((s) => s.userId)).size,
);

const statusCounts = computed(() => {
  const counts = { active: 0, pending: 0, expired: 0, cancelled: 0 };
  const idxMap = monthIndexMap.value;
  for (const s of props.subs) {
    const key = dayjs(s.startedAt).format('YYYY-MM');
    if (idxMap.has(key)) {
      if (s.status in counts) counts[s.status] += 1;
    }
  }
  return counts;
});

// Tổng số đơn phát sinh trong kỳ
const periodTotalOrders = computed(() =>
  statusCounts.value.active +
  statusCounts.value.pending +
  statusCounts.value.expired +
  statusCounts.value.cancelled,
);

// Số đơn đã kích hoạt thành công (đã thanh toán: gồm đang chạy + đã xong + đã đổi/huỷ)
const periodActivatedOrders = computed(() =>
  statusCounts.value.active +
  statusCounts.value.expired +
  statusCounts.value.cancelled,
);

// Tỷ lệ chuyển đổi kích hoạt thành công (%)
const periodSuccessRate = computed(() => {
  const total = periodTotalOrders.value;
  if (total === 0) return 0;
  return Math.round((periodActivatedOrders.value / total) * 100);
});

// Biểu đồ cột: tổng số đơn phát sinh theo từng tháng
const miniBars = computed(() => {
  const n = props.rangeMonths;
  const counts = Array<number>(n).fill(0);
  const fullLabels = Array.from({ length: n }, (_, i) =>
    dayjs().subtract(n - 1 - i, 'month').format('MM/YYYY'),
  );
  const shortLabels = Array.from({ length: n }, (_, i) =>
    `T${dayjs().subtract(n - 1 - i, 'month').format('M')}`,
  );
  const idxMap = monthIndexMap.value;
  for (const s of props.subs) {
    const key = dayjs(s.startedAt).format('YYYY-MM');
    const idx = idxMap.get(key);
    if (idx !== undefined) counts[idx] += 1;
  }
  const max = Math.max(...counts, 1);
  return counts.map((c, i) => ({
    label: fullLabels[i],
    shortLabel: shortLabels[i],
    count: c,
    h: Math.max(14, Math.round((c / max) * 100)),
    isCurrent: i === n - 1,
  }));
});
</script>

<template>
  <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
    <!-- CỘT 1: Doanh thu đăng ký (Financial Flow - Theo kỳ) -->
    <div
      class="anim-card flex flex-col justify-between rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
      style="animation-delay: 60ms;"
    >
      <div>
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3">
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]"
            >
              <TrendingUp class="h-5 w-5" />
            </span>
            <div>
              <p class="text-[14px] font-semibold text-[#17243a]">Doanh thu đăng ký</p>
              <p class="text-xs text-[#8298b8]">Tổng thu · {{ rangeLabel }}</p>
            </div>
          </div>
          <span
            v-if="trendDelta !== null && Math.abs(trendDelta) <= 500"
            class="inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
            :class="trendDelta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'"
          >
            <ArrowUpRight v-if="trendDelta >= 0" class="h-3 w-3" />
            <ArrowDownRight v-else class="h-3 w-3" />
            {{ trendDelta >= 0 ? '+' : '' }}{{ animInt(trendDelta) }}%
          </span>
          <span
            v-else
            class="inline-flex shrink-0 items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700"
          >
            {{ rangeLabel }}
          </span>
        </div>

        <div class="mt-4 flex items-baseline gap-2">
          <p class="text-[28px] font-bold leading-none tracking-tight tabular-nums text-[#0b1533]">
            {{ formatFullVnd(animInt(trendTotal)) }}
          </p>
          <span class="text-xs font-medium text-[#8298b8]">tổng thu thực nhận</span>
        </div>
      </div>

      <div class="trend-chart-wrap -mx-2 mt-2">
        <apexchart
          type="area"
          height="165"
          :options="trendOptions"
          :series="trendSeries"
        />
      </div>
    </div>

    <!-- CỘT 2: Đơn hàng & Tăng trưởng (Orders & Funnel - Theo kỳ) -->
    <div
      class="anim-card flex flex-col justify-between rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
      style="animation-delay: 140ms;"
    >
      <div>
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3">
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]"
            >
              <ShoppingBag class="h-5 w-5" />
            </span>
            <div>
              <p class="text-[14px] font-semibold text-[#17243a]">Đơn hàng & Tăng trưởng</p>
              <p class="text-xs text-[#8298b8]">Phát sinh · {{ rangeLabel }}</p>
            </div>
          </div>
          <span
            class="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700"
            :title="`${periodActivatedOrders} đơn đã thanh toán kích hoạt trên tổng ${periodTotalOrders} đơn phát sinh`"
          >
            {{ animInt(periodSuccessRate) }}% kích hoạt
          </span>
        </div>

        <div class="mt-4 flex items-baseline gap-2">
          <p class="text-[28px] font-bold leading-none tracking-tight tabular-nums text-[#0b1533]">
            {{ animInt(periodTotalOrders) }}
          </p>
          <span class="text-xs font-medium text-[#8298b8]">tổng đơn phát sinh</span>
        </div>

        <!-- Mini bar: số lượng đơn phát sinh qua từng tháng -->
        <div
          class="mt-4 flex h-[84px] items-end px-1"
          :class="rangeMonths === 12 ? 'gap-1' : rangeMonths === 3 ? 'gap-4' : 'gap-2'"
        >
          <div
            v-for="(b, i) in miniBars"
            :key="i"
            class="group flex h-full flex-1 flex-col items-center justify-end"
            :title="`Tháng ${b.label}: ${b.count} đơn phát sinh`"
          >
            <span
              class="mb-1 font-semibold tabular-nums leading-none"
              :class="[
                b.isCurrent ? 'text-[#2a78d6]' : 'text-[#8298b8]',
                rangeMonths === 12 ? 'text-[9px]' : 'text-[10px]',
              ]"
            >
              {{ animInt(b.count) }}
            </span>
            <div class="flex w-full flex-1 items-end">
              <div
                class="w-full rounded-t-md transition-all duration-700 ease-out"
                :class="b.isCurrent ? 'bg-[#2a78d6]' : 'bg-[#2a78d6]/25 group-hover:bg-[#2a78d6]/45'"
                :style="{
                  height: barsReady ? `${b.h}%` : '6%',
                  transitionDelay: `${i * (rangeMonths === 12 ? 35 : 70)}ms`,
                }"
              />
            </div>
            <span
              class="mt-1.5 font-medium leading-none"
              :class="[
                b.isCurrent ? 'font-bold text-[#17243a]' : 'text-[#94a3b8]',
                rangeMonths === 12 ? 'text-[9px]' : 'text-[10px]',
              ]"
            >
              {{ b.shortLabel }}
            </span>
          </div>
        </div>
      </div>

      <!-- Tỷ lệ chuyển đổi đơn hàng (Conversion breakdown) -->
      <div class="mt-4 border-t border-gray-100 pt-3">
        <!-- Segmented conversion bar -->
        <div class="flex h-2 overflow-hidden rounded-full bg-slate-100 gap-0.5">
          <div
            class="h-full rounded-full bg-emerald-500 transition-all duration-700"
            :style="{ width: barsReady ? `${periodSuccessRate}%` : '0%' }"
            :title="`Đã kích hoạt: ${periodActivatedOrders} đơn (${periodSuccessRate}%)`"
          />
          <div
            class="h-full rounded-full bg-amber-400 transition-all duration-700"
            :style="{ width: barsReady ? `${100 - periodSuccessRate}%` : '0%' }"
            :title="`Chờ thanh toán: ${statusCounts.pending} đơn (${100 - periodSuccessRate}%)`"
          />
        </div>

        <div class="mt-2.5 flex items-center justify-between text-xs">
          <div class="flex items-center gap-1.5 font-medium text-emerald-700">
            <span class="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
            <span>Đã kích hoạt:</span>
            <strong class="tabular-nums">{{ animInt(periodActivatedOrders) }}</strong>
          </div>
          <div class="flex items-center gap-1.5 font-medium text-amber-700">
            <span class="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
            <span>Chờ xử lý:</span>
            <strong class="tabular-nums">{{ animInt(statusCounts.pending) }}</strong>
          </div>
        </div>
      </div>
    </div>

    <!-- CỘT 3: Gói đang kích hoạt (Active Base - Real-time Snapshot) -->
    <div
      class="anim-card flex flex-col justify-between rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
      style="animation-delay: 220ms;"
    >
      <div>
        <div class="flex items-start justify-between gap-3">
          <div class="flex items-center gap-3">
            <span
              class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]"
            >
              <Wallet class="h-5 w-5" />
            </span>
            <div>
              <p class="text-[14px] font-semibold text-[#17243a]">Gói đang kích hoạt</p>
              <p class="text-xs text-[#8298b8]">{{ animInt(activeSubs.length) }} gói · Thời điểm hiện tại</p>
            </div>
          </div>
          <span
            class="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700"
          >
            Hiện tại
          </span>
        </div>

        <div class="mt-4 flex items-baseline gap-2">
          <p class="text-[28px] font-bold leading-none tracking-tight tabular-nums text-[#0b1533]">
            {{ formatFullVnd(animInt(activeValue)) }}
          </p>
          <span class="text-xs font-medium text-[#8298b8]">
            · {{ animInt(activeUsers) }} tài khoản đang chạy
          </span>
        </div>
        <p class="mt-1 text-[11px] text-[#8298b8]">
          Theo giá gói hiện tại, không phải tiền đã thu.
        </p>

        <!-- Segmented progress bar -->
        <div class="mt-4 flex h-2.5 overflow-hidden rounded-full bg-slate-100 p-0.5 gap-0.5">
          <div
            v-for="b in kpi1DisplaySlices"
            :key="b.code"
            class="h-full rounded-full transition-all duration-1000 ease-out"
            :style="{
              width: barsReady ? `${Math.max(b.pct, 4)}%` : '0%',
              background: b.color,
            }"
            :title="`${b.displayName}: ${b.count} gói · ${formatFullVnd(b.value)} (${b.pct}%)`"
          />
          <div v-if="kpi1DisplaySlices.length === 0" class="h-full w-full rounded-full bg-slate-200" />
        </div>
      </div>

      <!-- Danh sách gói: bấm vào gói để xem ngay gói đó -->
      <ul class="mt-4 space-y-2 border-t border-gray-100 pt-3.5 text-xs">
        <li
          v-for="b in kpi1DisplaySlices"
          :key="b.code"
          class="flex items-center justify-between gap-2"
        >
          <button
            type="button"
            class="group flex min-w-0 items-center gap-2 text-left"
            :title="b.code !== 'OTHER' ? `Xem chi tiết gói ${b.displayName}` : ''"
            @click="b.code !== 'OTHER' && b.planId ? emit('drilldown-plan', b.planId) : undefined"
          >
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: b.color }" />
            <span
              class="truncate font-medium text-[#17243a]"
              :class="b.code !== 'OTHER' ? 'group-hover:text-[#2a78d6] group-hover:underline' : ''"
            >
              {{ b.displayName }}
            </span>
          </button>
          <div class="flex shrink-0 items-center gap-2 tabular-nums">
            <span class="text-[11px] font-medium text-[#8298b8]">
              {{ animInt(b.count) }} gói
            </span>
            <span class="font-semibold text-[#17243a]">{{ formatFullVnd(animInt(b.value)) }}</span>
            <span class="w-9 rounded bg-slate-100 py-0.5 text-center text-[11px] font-semibold text-[#536a8d]">
              {{ animInt(b.pct) }}%
            </span>
          </div>
        </li>
        <li v-if="kpi1DisplaySlices.length === 0" class="py-2 text-center text-[#8298b8]">
          Chưa có gói đang hoạt động
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
@keyframes fadeSlideUp {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.anim-card {
  animation: fadeSlideUp 0.55s cubic-bezier(0.16, 1, 0.3, 1) both;
}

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
