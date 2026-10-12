<script setup lang="ts">
/**
 * TestSubView (testsub.vue) — MOCKUP dashboard "Subscription Analytics" theo
 * ảnh mẫu Dribbble (SaaS Analytics Dashboard): hero tối + 3 KPI card + bảng
 * subscription gần đây + donut hiệu suất gói.
 *
 * ⚠️ FILE TEST UI — route /admin/testsub. Trang chính thức vẫn là
 * SubscriptionsView (/admin/subscriptions), không bị ảnh hưởng.
 *
 * Data: GET /subscriptions (admin) 1 lần (limit 100) — toàn bộ KPI/biểu đồ
 * tính client-side:
 *  - KPI 1  Giá trị định kỳ : tổng giá trị sub ĐANG CHẠY, tách theo gói
 *            (segmented bar + legend top 3 + "Khác").
 *  - KPI 2  Xu hướng        : giá trị đăng ký theo tháng (area chart), badge
 *            delta = tháng này vs tháng trước. Select "khoảng thời gian"
 *            đổi số tháng (3/6/12).
 *  - KPI 3  User hoạt động  : số user có sub đang chạy + mini bar (số sub mới
 *            theo tháng) + 3 mini stats (tỷ lệ đang chạy / mới 30 ngày / huỷ).
 *  - Bảng   Subscription gần đây (mới nhất trước, 5/8 dòng tuỳ "Xem tất cả").
 *  - Donut  Hiệu suất gói: share giá trị đang chạy theo gói (palette đã
 *            validate: #2a78d6 #eb6834 #1baf7a + xám cho "Khác").
 */
import { ref, computed, onMounted, markRaw } from 'vue';
import { useRouter } from 'vue-router';
import VueApexCharts from 'vue3-apexcharts';
import dayjs from 'dayjs';
import { useAuthStore } from '@stores/auth';
import { subscriptionApi } from '@/services/subscription.api';
import {
  Wallet, TrendingUp, Users, RefreshCw, ArrowRight,
  ArrowUpRight, ArrowDownRight,
} from 'lucide-vue-next';
import type { SubscriptionHistoryItem, SubscriptionStatus } from '@/types/billing';

const auth = useAuthStore();
const router = useRouter();
const apexchart = markRaw(VueApexCharts);

/** Drill-down: bấm user/gói trong bảng → mở chi tiết ở trang chính. */
const goUserSubs = (userId: string) =>
  router.push({ name: 'admin-subscriptions', query: { user: userId } });
const goPlanSubs = (planId: string) =>
  router.push({ name: 'admin-subscriptions', query: { plan: planId } });

// ============================================================================
// Data
// ============================================================================
const subs = ref<SubscriptionHistoryItem[]>([]);
const loading = ref(false);

async function fetchSubs() {
  loading.value = true;
  try {
    const res = await subscriptionApi.list({ page: 1, limit: 100 });
    subs.value = res.data;
  } catch {
    subs.value = [];
  } finally {
    loading.value = false;
  }
}
onMounted(fetchSubs);

// ============================================================================
// Hero — lời chào + khoảng thời gian
// ============================================================================
const today = new Date().toLocaleDateString('vi-VN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const greeting = (() => {
  const h = new Date().getHours();
  if (h < 12) return 'Chào buổi sáng';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
})();

const RANGE_OPTIONS = [
  { months: 3, label: '3 tháng qua' },
  { months: 6, label: '6 tháng qua' },
  { months: 12, label: '12 tháng qua' },
];
const rangeMonths = ref(6);
const rangeLabel = computed(
  () => RANGE_OPTIONS.find((o) => o.months === rangeMonths.value)?.label ?? '',
);

// ============================================================================
// KPI 1 — Giá trị định kỳ (sub đang chạy, tách theo gói)
// ============================================================================
const activeSubs = computed(() => subs.value.filter((s) => s.status === 'active'));

const BREAKDOWN_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#9ca3af'];

const breakdown = computed(() => {
  const map = new Map<string, { code: string; name: string; value: number }>();
  for (const s of activeSubs.value) {
    const cur = map.get(s.planCode) ?? { code: s.planCode, name: s.planName, value: 0 };
    cur.value += Number(s.priceVnd);
    map.set(s.planCode, cur);
  }
  const rows = [...map.values()].sort((a, b) => b.value - a.value);
  const total = rows.reduce((acc, r) => acc + r.value, 0);
  const top = rows
    .slice(0, 3)
    .map((r) => ({ ...r, pct: total ? Math.round((r.value / total) * 100) : 0 }));
  const rest = rows.slice(3).reduce((acc, r) => acc + r.value, 0);
  if (rest > 0) {
    top.push({
      code: 'other',
      name: 'Khác',
      value: rest,
      pct: total ? Math.round((rest / total) * 100) : 0,
    });
  }
  return { rows: top, total };
});

const breakdownColor = (code: string): string =>
  code === 'other' ? '#9ca3af' : BREAKDOWN_COLORS[breakdown.value.rows.findIndex((r) => r.code === code) % 3];

/** Delta giá trị đăng ký: 30 ngày gần nhất vs 30 ngày trước đó. */
const periodDelta = computed<number | null>(() => {
  const now = dayjs();
  let cur = 0;
  let prev = 0;
  for (const s of subs.value) {
    if (s.status === 'pending' || s.status === 'cancelled') continue;
    const days = now.diff(dayjs(s.startedAt), 'day');
    if (days >= 0 && days < 30) cur += Number(s.priceVnd);
    else if (days >= 30 && days < 60) prev += Number(s.priceVnd);
  }
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
});

// ============================================================================
// KPI 2 — Xu hướng đăng ký (area chart theo rangeMonths)
// ============================================================================
const trendCategories = computed(() =>
  Array.from({ length: rangeMonths.value }, (_, i) => {
    const d = dayjs().subtract(rangeMonths.value - 1 - i, 'month');
    return rangeMonths.value > 6 ? d.format('MM/YYYY') : d.format('DD/MM');
  }),
);

const trendBuckets = computed(() => {
  const m = rangeMonths.value;
  const buckets = Array<number>(m).fill(0);
  for (const s of subs.value) {
    if (s.status === 'pending' || s.status === 'cancelled') continue;
    const idx = m - 1 - dayjs().diff(dayjs(s.startedAt), 'month');
    if (idx >= 0 && idx < m) buckets[idx] += Number(s.priceVnd);
  }
  return buckets;
});

const trendSeries = computed(() => [
  { name: 'Giá trị đăng ký', data: trendBuckets.value },
]);
const trendTotal = computed(() => trendBuckets.value.reduce((a, b) => a + b, 0));

const trendDelta = computed<number | null>(() => {
  const d = trendBuckets.value;
  const cur = d[d.length - 1] ?? 0;
  const prev = d[d.length - 2] ?? 0;
  if (!prev) return null;
  return Math.round(((cur - prev) / prev) * 100);
});

const trendOptions = computed(() => ({
  chart: {
    type: 'area' as const,
    toolbar: { show: false },
    zoom: { enabled: false },
    fontFamily: 'inherit',
  },
  colors: ['#2a78d6'],
  dataLabels: { enabled: false },
  stroke: { curve: 'smooth' as const, width: 2 },
  fill: {
    type: 'gradient',
    gradient: { shadeIntensity: 1, opacityFrom: 0.3, opacityTo: 0.04, stops: [0, 100] },
  },
  xaxis: {
    categories: trendCategories.value,
    axisBorder: { show: false },
    axisTicks: { show: false },
    labels: { style: { colors: '#9fb2cc', fontSize: '10px' } },
  },
  yaxis: {
    labels: {
      formatter: (v: number) => formatRevenue(v),
      style: { colors: '#9fb2cc', fontSize: '10px' },
    },
  },
  grid: { borderColor: '#eef2f7', strokeDashArray: 4, xaxis: { lines: { show: false } } },
  tooltip: { y: { formatter: (v: number) => formatRevenue(Number(v)) } },
}));

// ============================================================================
// KPI 3 — Người dùng hoạt động + mini bars + mini stats
// ============================================================================
const activeUsers = computed(
  () => new Set(activeSubs.value.map((s) => s.userId)).size,
);
const newUsers30 = computed(
  () =>
    new Set(
      subs.value
        .filter((s) => dayjs().diff(dayjs(s.startedAt), 'day') <= 30)
        .map((s) => s.userId),
    ).size,
);
const activeRate = computed(() =>
  subs.value.length ? Math.round((activeSubs.value.length / subs.value.length) * 100) : 0,
);
const cancelRate = computed(() =>
  subs.value.length
    ? Math.round(
        (subs.value.filter((s) => s.status === 'cancelled').length /
          subs.value.length) *
          100,
      )
    : 0,
);

/** Mini bar: số subscription mới theo 6 tháng (chiều cao % so với tháng max). */
const miniBars = computed(() => {
  const counts = Array<number>(6).fill(0);
  for (const s of subs.value) {
    const idx = 5 - dayjs().diff(dayjs(s.startedAt), 'month');
    if (idx >= 0 && idx < 6) counts[idx] += 1;
  }
  const max = Math.max(...counts, 1);
  return counts.map((c) => ({ count: c, h: Math.max(8, Math.round((c / max) * 100)) }));
});

// ============================================================================
// Bảng — Subscription gần đây
// ============================================================================
const STATUS_META: Record<SubscriptionStatus, { label: string; cls: string; dot: string }> = {
  active: { label: 'Đang chạy', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  expired: { label: 'Hết hạn', cls: 'border-gray-200 bg-gray-100 text-gray-500', dot: 'bg-gray-400' },
  cancelled: { label: 'Đã huỷ', cls: 'border-red-200 bg-red-50 text-red-600', dot: 'bg-red-500' },
  pending: { label: 'Chờ xử lý', cls: 'border-amber-200 bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
};

const recentSubs = computed(() =>
  [...subs.value].sort(
    (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime(),
  ),
);
const showAllRecent = ref(false);
const visibleRecent = computed(() =>
  showAllRecent.value ? recentSubs.value.slice(0, 10) : recentSubs.value.slice(0, 5),
);

const cycleText = (days: number): string =>
  days === 30 ? 'Tháng' : days === 365 ? 'Năm' : `${days} ngày`;

const AVATAR_COLORS = ['#4f46e5', '#0ea5e9', '#f97316', '#10b981', '#ec4899'];
const avatarColor = (seed: string): string => {
  const sum = [...seed].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
};

// ============================================================================
// Donut — Hiệu suất gói
// ============================================================================
const donutSeries = computed(() => breakdown.value.rows.map((r) => r.value));
const donutOptions = computed(() => ({
  chart: { type: 'donut' as const, fontFamily: 'inherit' },
  colors: breakdown.value.rows.map((r) =>
    r.code === 'other' ? '#9ca3af' : BREAKDOWN_COLORS[breakdown.value.rows.findIndex((x) => x.code === r.code) % 3],
  ),
  labels: breakdown.value.rows.map((r) => r.name),
  dataLabels: { enabled: false },
  legend: { show: false },
  stroke: { width: 2, colors: ['#ffffff'] },
  plotOptions: {
    pie: {
      donut: {
        size: '74%',
        labels: {
          show: true,
          name: { show: true, fontSize: '12px', color: '#8298b8', offsetY: -4 },
          value: {
            show: true,
            fontSize: '20px',
            fontWeight: 700,
            color: '#17243a',
            offsetY: 4,
            formatter: (v: string) => formatRevenue(Number(v)),
          },
          total: {
            show: true,
            label: 'Tổng giá trị',
            fontSize: '12px',
            color: '#8298b8',
            formatter: (w: { globals: { seriesTotals: number[] } }) =>
              formatRevenue(w.globals.seriesTotals.reduce((a, b) => a + b, 0)),
          },
        },
      },
    },
  },
  tooltip: { y: { formatter: (v: number) => formatRevenue(Number(v)) } },
}));

// ============================================================================
// Format helpers
// ============================================================================
// Doanh thu — 4 nấc: <1tr full ₫ · <10tr 1 chữ số lẻ · <1tỷ tr · >=1tỷ tỷ
const formatRevenue = (vnd: string | number | undefined): string => {
  if (vnd === undefined) return '—';
  const n = Number(vnd);
  if (n === 0) return '0đ';
  if (n >= 1_000_000_000) {
    const ty = n / 1_000_000_000;
    const text =
      ty >= 10
        ? Math.round(ty).toLocaleString('vi-VN')
        : ty.toFixed(1).replace('.', ',').replace(',0', '');
    return `${text}tỷ`;
  }
  if (n < 1_000_000) return `${n.toLocaleString('vi-VN')}₫`;
  if (n < 10_000_000) {
    const text = (n / 1_000_000).toFixed(1).replace('.', ',').replace(',0', '');
    return `${text}tr`;
  }
  return `${Math.round(n / 1_000_000).toLocaleString('vi-VN')}tr`;
};

const priceOrFree = (vnd: string): string =>
  Number(vnd) === 0 ? 'Miễn phí' : formatRevenue(vnd);
</script>

<template>
  <div class="font-poppins min-h-screen bg-white px-4 py-6 sm:px-6 sm:py-8">
    <div class="mx-auto max-w-6xl space-y-5">

      <!-- ===== HERO tối ===== -->
      <div
        class="relative overflow-hidden rounded-[20px] p-6 text-white sm:p-8"
        style="background: linear-gradient(115deg, #0a1330 0%, #0e2a6d 45%, #1d4ed8 100%);"
      >
        <!-- Glow trang trí -->
        <div class="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-blue-500/30 blur-3xl" />
        <div class="pointer-events-none absolute -bottom-28 left-1/3 h-64 w-64 rounded-full bg-sky-400/20 blur-3xl" />

        <div class="relative z-[5] flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div class="min-w-0">
            <p class="text-[13px] capitalize text-white/70">{{ today }}</p>
            <h1 class="mt-1 text-[28px] font-bold leading-tight tracking-[-0.5px] sm:text-[34px]">
              {{ greeting }}, {{ auth.user?.fullName ?? 'Quản trị viên' }}
            </h1>
            <p class="mt-1.5 text-[13.5px] text-white/75">
              Đây là tình hình subscription của hệ thống hôm nay.
            </p>
          </div>

          <div class="flex shrink-0 items-center gap-2.5">
            <select
              v-model.number="rangeMonths"
              class="h-[42px] cursor-pointer rounded-xl border border-white/25 bg-white/10 px-3.5 text-[13px] font-medium text-white outline-none backdrop-blur-[2px]"
              title="Khoảng thời gian"
            >
              <option
                v-for="o in RANGE_OPTIONS"
                :key="o.months"
                :value="o.months"
                class="text-[#17243a]"
              >
                {{ o.label }}
              </option>
            </select>

            <button
              type="button"
              :disabled="loading"
              class="flex h-[42px] w-[42px] items-center justify-center rounded-full border border-white/25 bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-50"
              title="Làm mới dữ liệu"
              aria-label="Làm mới dữ liệu"
              @click="fetchSubs"
            >
              <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': loading }" />
            </button>
          </div>
        </div>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="grid gap-5 lg:grid-cols-3">
        <div v-for="n in 3" :key="n" class="h-[210px] animate-pulse rounded-2xl bg-slate-100" />
        <div class="h-[300px] animate-pulse rounded-2xl bg-slate-100 lg:col-span-2" />
        <div class="h-[300px] animate-pulse rounded-2xl bg-slate-100" />
      </div>

      <template v-else>
        <!-- ===== 3 KPI CARDS ===== -->
        <div class="grid gap-5 lg:grid-cols-3">
          <!-- KPI 1: Giá trị định kỳ -->
          <div
            class="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <span
                  class="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]"
                >
                  <Wallet class="h-5 w-5" />
                </span>
                <div>
                  <p class="text-[14px] font-semibold text-[#17243a]">Giá trị định kỳ</p>
                  <p class="text-xs text-[#8298b8]">Subscription đang chạy</p>
                </div>
              </div>
              <span
                v-if="periodDelta !== null"
                class="inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                :class="periodDelta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'"
              >
                <ArrowUpRight v-if="periodDelta >= 0" class="h-3 w-3" />
                <ArrowDownRight v-else class="h-3 w-3" />
                {{ periodDelta >= 0 ? '+' : '' }}{{ periodDelta }}%
              </span>
            </div>

            <p class="mt-4 text-[30px] font-bold leading-none tracking-tight text-[#0b1533]">
              {{ formatRevenue(breakdown.total) }}
            </p>

            <!-- Segmented bar theo gói -->
            <div
              class="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-gray-100"
            >
              <span
                v-for="r in breakdown.rows"
                :key="r.code"
                :style="{ width: `${r.pct}%`, background: breakdownColor(r.code) }"
              />
            </div>

            <!-- Legend -->
            <div class="mt-4 space-y-2">
              <div
                v-for="r in breakdown.rows"
                :key="r.code"
                class="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2 text-[13px]"
              >
                <span class="h-2 w-2 rounded-full" :style="{ background: breakdownColor(r.code) }" />
                <span class="flex min-w-0 items-center gap-1.5">
                  <span class="truncate text-[#536a8d]">{{ r.name }}</span>
                  <span
                    v-if="r.code !== 'other'"
                    class="shrink-0 rounded bg-slate-100 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-[#536a8d]"
                  >
                    {{ r.code }}
                  </span>
                </span>
                <span class="font-semibold text-[#17243a]">{{ formatRevenue(r.value) }}</span>
                <span class="w-10 text-right text-xs text-[#8298b8]">{{ r.pct }}%</span>
              </div>
            </div>
          </div>

          <!-- KPI 2: Xu hướng đăng ký -->
          <div
            class="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <span
                  class="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]"
                >
                  <TrendingUp class="h-5 w-5" />
                </span>
                <div>
                  <p class="text-[14px] font-semibold text-[#17243a]">Xu hướng đăng ký</p>
                  <p class="text-xs text-[#8298b8]">Tổng giá trị · {{ rangeLabel }}</p>
                </div>
              </div>
              <span
                v-if="trendDelta !== null"
                class="inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                :class="trendDelta >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'"
              >
                <ArrowUpRight v-if="trendDelta >= 0" class="h-3 w-3" />
                <ArrowDownRight v-else class="h-3 w-3" />
                {{ trendDelta >= 0 ? '+' : '' }}{{ trendDelta }}%
              </span>
            </div>

            <p class="mt-4 text-[30px] font-bold leading-none tracking-tight text-[#0b1533]">
              {{ formatRevenue(trendTotal) }}
            </p>

            <div class="-mx-2 mt-2">
              <apexchart
                type="area"
                height="150"
                :options="trendOptions"
                :series="trendSeries"
              />
            </div>
          </div>

          <!-- KPI 3: Người dùng hoạt động -->
          <div
            class="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <span
                  class="flex h-10 w-10 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]"
                >
                  <Users class="h-5 w-5" />
                </span>
                <div>
                  <p class="text-[14px] font-semibold text-[#17243a]">Người dùng hoạt động</p>
                  <p class="text-xs text-[#8298b8]">Có subscription đang chạy</p>
                </div>
              </div>
              <span
                class="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
              >
                <ArrowUpRight class="h-3 w-3" />
                +{{ newUsers30 }}
              </span>
            </div>

            <p class="mt-4 text-[30px] font-bold leading-none tracking-tight text-[#0b1533]">
              {{ activeUsers }}
            </p>

            <!-- Mini bar: sub mới theo tháng -->
            <div class="mt-4 flex h-14 items-end gap-1.5">
              <div
                v-for="(b, i) in miniBars"
                :key="i"
                class="flex-1 rounded-t-md bg-[#2a78d6]/25"
                :style="{ height: `${b.h}%` }"
                :title="`${b.count} sub mới`"
              />
            </div>

            <!-- Mini stats -->
            <div class="mt-4 grid grid-cols-3 divide-x divide-gray-100 border-t border-gray-100 pt-3 text-center">
              <div>
                <p class="text-[11px] text-[#8298b8]">Đang chạy</p>
                <p class="text-[15px] font-bold text-[#17243a]">{{ activeRate }}%</p>
              </div>
              <div>
                <p class="text-[11px] text-[#8298b8]">Mới 30 ngày</p>
                <p class="text-[15px] font-bold text-[#17243a]">{{ newUsers30 }}</p>
              </div>
              <div>
                <p class="text-[11px] text-[#8298b8]">Tỷ lệ huỷ</p>
                <p class="text-[15px] font-bold text-[#17243a]">{{ cancelRate }}%</p>
              </div>
            </div>
          </div>
        </div>

        <!-- ===== Hàng dưới: Recent + Donut ===== -->
        <div class="grid gap-5 lg:grid-cols-5">
          <!-- Subscription gần đây -->
          <div
            class="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] lg:col-span-3"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <p class="text-[15px] font-semibold text-[#17243a]">Subscription gần đây</p>
                <p class="mt-0.5 text-xs text-[#8298b8]">Mới nhất theo ngày bắt đầu</p>
              </div>
              <button
                type="button"
                class="inline-flex items-center gap-1 text-[13px] font-semibold text-[#2a78d6] transition hover:opacity-80"
                @click="showAllRecent = !showAllRecent"
              >
                {{ showAllRecent ? 'Thu gọn' : 'Xem tất cả' }}
                <ArrowRight
                  class="h-3.5 w-3.5 transition-transform"
                  :class="showAllRecent ? 'rotate-90' : ''"
                />
              </button>
            </div>

            <div class="mt-4 overflow-x-auto">
              <table class="w-full min-w-[560px] text-sm">
                <thead>
                  <tr class="border-b border-gray-100 text-left text-[11px] uppercase tracking-wider text-[#9fb2cc]">
                    <th class="py-2.5 pr-3 font-semibold">Người dùng</th>
                    <th class="py-2.5 pr-3 font-semibold">Gói</th>
                    <th class="py-2.5 pr-3 font-semibold">Giá</th>
                    <th class="py-2.5 pr-3 font-semibold">Chu kỳ</th>
                    <th class="py-2.5 font-semibold">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in visibleRecent"
                    :key="row.id"
                    class="border-b border-gray-50 last:border-0"
                  >
                    <td class="py-3 pr-3">
                      <button
                        type="button"
                        class="group flex items-center gap-2.5 text-left"
                        title="Xem subscription của user này"
                        @click="goUserSubs(row.userId)"
                      >
                        <img
                          v-if="row.userAvatarUrl"
                          :src="row.userAvatarUrl"
                          :alt="row.userFullName ?? 'user'"
                          class="h-8 w-8 shrink-0 rounded-lg object-cover"
                        />
                        <span
                          v-else
                          class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[12px] font-bold text-white"
                          :style="{ background: avatarColor(row.userEmail ?? row.userId) }"
                        >
                          {{ (row.userFullName ?? row.userEmail ?? 'U').slice(0, 1).toUpperCase() }}
                        </span>
                        <span class="min-w-0">
                          <span
                            class="block truncate text-[13px] font-semibold text-[#17243a] group-hover:text-[#2a78d6] group-hover:underline"
                          >
                            {{ row.userFullName ?? 'Không tên' }}
                          </span>
                          <span class="block truncate text-[11px] text-[#8298b8]">
                            {{ row.userEmail ?? row.userId.slice(0, 8) }}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td class="py-3 pr-3">
                      <button
                        type="button"
                        class="group text-left"
                        title="Xem subscription của gói này"
                        @click="goPlanSubs(row.planId)"
                      >
                        <p
                          class="text-[13px] font-semibold text-[#17243a] group-hover:text-[#2a78d6] group-hover:underline"
                        >
                          {{ row.planName }}
                        </p>
                        <p class="text-[11px] uppercase text-[#8298b8]">
                          {{ row.planCode }} · {{ row.planDurationDays }} ngày
                        </p>
                      </button>
                    </td>
                    <td class="whitespace-nowrap py-3 pr-3 font-semibold text-[#17243a]">
                      {{ priceOrFree(row.priceVnd) }}
                    </td>
                    <td class="whitespace-nowrap py-3 pr-3 text-[#536a8d]">
                      {{ cycleText(row.planDurationDays) }}
                    </td>
                    <td class="py-3">
                      <span
                        class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold"
                        :class="STATUS_META[row.status].cls"
                      >
                        <span class="h-1.5 w-1.5 rounded-full" :class="STATUS_META[row.status].dot" />
                        {{ STATUS_META[row.status].label }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Hiệu suất gói -->
          <div
            class="rounded-2xl border border-gray-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] lg:col-span-2"
          >
            <div>
              <p class="text-[15px] font-semibold text-[#17243a]">Hiệu suất gói</p>
              <p class="mt-0.5 text-xs text-[#8298b8]">Giá trị đang chạy theo từng gói</p>
            </div>

            <div v-if="breakdown.total > 0" class="mt-2 flex items-center gap-4">
              <div class="min-w-0 flex-1">
                <apexchart
                  type="donut"
                  height="210"
                  :options="donutOptions"
                  :series="donutSeries"
                />
              </div>
              <div class="shrink-0 space-y-3">
                <div
                  v-for="r in breakdown.rows"
                  :key="r.code"
                  class="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2 text-[13px]"
                >
                  <span
                    class="h-2.5 w-2.5 rounded-full"
                    :style="{ background: breakdownColor(r.code) }"
                  />
                  <span class="flex min-w-0 items-center gap-1">
                    <span class="max-w-[72px] truncate text-[#536a8d]">{{ r.name }}</span>
                    <span
                      v-if="r.code !== 'other'"
                      class="shrink-0 rounded bg-slate-100 px-1 py-px text-[9px] font-bold uppercase tracking-wide text-[#536a8d]"
                    >
                      {{ r.code }}
                    </span>
                  </span>
                  <span class="font-semibold text-[#17243a]">{{ formatRevenue(r.value) }}</span>
                  <span class="w-9 text-right text-xs text-[#8298b8]">{{ r.pct }}%</span>
                </div>
              </div>
            </div>

            <p v-else class="py-10 text-center text-sm text-[#8298b8]">
              Chưa có subscription đang chạy để thống kê
            </p>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
