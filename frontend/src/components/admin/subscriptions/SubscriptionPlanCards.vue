<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import {
  Search,
  Package,
  ChevronLeft,
  ChevronRight,
  Loader2,
  ArrowRight,
  Crown,
  Zap,
  Sparkles,
} from 'lucide-vue-next';
import type { Plan } from '@/types/plan';
import type { SubscriptionHistoryItem } from '@/types/billing';
import {
  priceOrFree,
  cycleText,
  formatRevenue,
  buildPageNumbers,
} from '@/utils/format';

const props = withDefaults(
  defineProps<{
    plans: Plan[];
    subs: SubscriptionHistoryItem[];
    loading?: boolean;
  }>(),
  {
    loading: false,
  },
);

const emit = defineEmits<{
  (e: 'select', plan: Plan): void;
}>();

const planQuery = ref('');
const planStatusFilter = ref<'all' | 'active' | 'hidden'>('all');
const planCycleFilter = ref<'all' | 'month' | 'year'>('all');
const planPage = ref(1);
const PLAN_PAGE_SIZE = 6;

function getPlanIcon(code: string) {
  const upper = code.toUpperCase();
  if (upper.includes('PREMIUM') || upper.includes('VIP')) return Crown;
  if (upper.includes('PRO')) return Zap;
  if (upper.includes('FREE')) return Sparkles;
  return Package;
}

const planStatsMap = computed(() => {
  const map = new Map<string, { active: number; total: number; revenue: number }>();
  for (const s of props.subs) {
    const cur = map.get(s.planId) ?? { active: 0, total: 0, revenue: 0 };
    cur.total += 1;
    cur.revenue += Number(s.paidAmountVnd ?? 0);
    if (s.status === 'active') {
      cur.active += 1;
    }
    map.set(s.planId, cur);
  }
  return map;
});

function getPlanSummary(planId: string) {
  return planStatsMap.value.get(planId) ?? { active: 0, total: 0, revenue: 0 };
}

const filteredPlans = computed(() => {
  const q = planQuery.value.trim().toLowerCase();
  return props.plans.filter((p) => {
    const matchQuery =
      !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q);
    const matchStatus =
      planStatusFilter.value === 'all'
        ? true
        : planStatusFilter.value === 'active'
          ? p.isActive !== false
          : p.isActive === false;
    const matchCycle =
      planCycleFilter.value === 'all'
        ? true
        : planCycleFilter.value === 'month'
          ? p.durationDays < 180
          : p.durationDays >= 180;
    return matchQuery && matchStatus && matchCycle;
  });
});

const planTotalPages = computed(() =>
  Math.max(1, Math.ceil(filteredPlans.value.length / PLAN_PAGE_SIZE)),
);

const pagedPlans = computed(() =>
  filteredPlans.value.slice(
    (planPage.value - 1) * PLAN_PAGE_SIZE,
    planPage.value * PLAN_PAGE_SIZE,
  ),
);

const planPageNumbers = computed(() => buildPageNumbers(planTotalPages.value, planPage.value));

watch([planQuery, planStatusFilter, planCycleFilter], () => {
  planPage.value = 1;
});
</script>

<template>
  <div class="mt-5 space-y-5">
    <!-- Thanh công cụ tìm kiếm & lọc 2 tầng (Chu kỳ + Trạng thái) -->
    <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div class="relative flex-1 max-w-md">
        <Search class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8298b8]" />
        <input
          v-model="planQuery"
          type="text"
          placeholder="Tìm theo tên gói hoặc mã gói (VD: PREMIUM)..."
          class="h-10 w-full rounded-xl border border-gray-200 bg-slate-50/60 pl-10 pr-4 text-xs text-[#17243a] outline-none transition focus:border-[#2a78d6] focus:bg-white focus:ring-2 focus:ring-blue-100"
        />
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <!-- Lọc chu kỳ gói -->
        <div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            v-for="c in [
              { key: 'all', label: 'Tất cả chu kỳ' },
              { key: 'month', label: 'Gói tháng' },
              { key: 'year', label: 'Gói năm' },
            ] as const"
            :key="c.key"
            type="button"
            class="rounded-lg px-2.5 py-1.5 text-xs font-medium transition"
            :class="
              planCycleFilter === c.key
                ? 'bg-white font-semibold text-[#17243a] shadow-sm'
                : 'text-[#536a8d] hover:text-[#17243a]'
            "
            @click="planCycleFilter = c.key"
          >
            {{ c.label }}
          </button>
        </div>

        <!-- Lọc trạng thái đang mở / đã ẩn -->
        <div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            v-for="st in [
              { key: 'all', label: 'Tất cả' },
              { key: 'active', label: 'Đang mở' },
              { key: 'hidden', label: 'Đã ẩn' },
            ] as const"
            :key="st.key"
            type="button"
            class="rounded-lg px-2.5 py-1.5 text-xs font-medium transition"
            :class="
              planStatusFilter === st.key
                ? 'bg-white font-semibold text-[#17243a] shadow-sm'
                : 'text-[#536a8d] hover:text-[#17243a]'
            "
            @click="planStatusFilter = st.key"
          >
            {{ st.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="flex items-center justify-center py-16 text-xs text-[#8298b8]">
      <Loader2 class="mr-2 h-5 w-5 animate-spin text-[#2a78d6]" />
      Đang tải danh sách gói...
    </div>

    <!-- Không có kết quả -->
    <div v-else-if="pagedPlans.length === 0" class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-200 py-16 text-center">
      <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2a78d6]">
        <Package class="h-6 w-6" />
      </div>
      <p class="mt-3 text-sm font-semibold text-[#17243a]">Không tìm thấy gói nào phù hợp</p>
      <p class="mt-1 text-xs text-[#8298b8]">Thử đổi từ khoá tìm kiếm hoặc đặt lại bộ lọc chu kỳ / trạng thái</p>
    </div>

    <!-- Lưới thẻ gói tối giản sang trọng (Minimalist SaaS Tier Cards) -->
    <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="p in pagedPlans"
        :key="p.id"
        class="group relative flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.03)] transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_10px_25px_rgba(15,23,42,0.06)] cursor-pointer"
        @click="emit('select', p)"
      >
        <div>
          <!-- Header: Icon thanh lịch + Tên gói + Mã + Badge Trạng thái -->
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <span
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition-colors duration-200 group-hover:bg-[#2a78d6] group-hover:text-white"
              >
                <component :is="getPlanIcon(p.code)" class="h-5 w-5" />
              </span>
              <div class="min-w-0">
                <h3 class="truncate text-[15.5px] font-bold text-slate-900 transition-colors group-hover:text-[#2a78d6]">
                  {{ p.name }}
                </h3>
                <div class="mt-1 flex flex-wrap items-center gap-1.5">
                  <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-slate-600">
                    {{ p.code }}
                  </span>
                  <span
                    class="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 bg-slate-100/80"
                  >
                    {{ p.durationDays >= 180 ? 'Gói năm' : 'Gói tháng' }}
                  </span>
                </div>
              </div>
            </div>

            <!-- Trạng thái: Đang mở (xanh lá tinh tế) vs Đã ẩn (xám) -->
            <span
              class="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-medium border"
              :class="p.isActive !== false ? 'bg-emerald-50 text-emerald-700 border-emerald-200/60' : 'bg-slate-100 text-slate-500 border-slate-200/60'"
            >
              <span class="h-1.5 w-1.5 rounded-full" :class="p.isActive !== false ? 'bg-emerald-500' : 'bg-slate-400'" />
              {{ p.isActive !== false ? 'Đang mở' : 'Đã ẩn' }}
            </span>
          </div>

          <!-- Giá niêm yết & chu kỳ -->
          <div class="mt-4 flex items-baseline gap-1.5">
            <span class="text-[24px] font-bold tracking-tight tabular-nums text-slate-900">
              {{ priceOrFree(p.priceVnd) }}
            </span>
            <span class="text-xs font-medium text-slate-400">
              / {{ cycleText(p.durationDays) }}
            </span>
          </div>

          <!-- Dải số liệu 3 cột tinh tế (Thanh phân bổ chuẩn Stripe/Linear) -->
          <div class="mt-4 grid grid-cols-3 divide-x divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/70 py-2.5 px-1 text-center">
            <div class="px-1">
              <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Đang dùng</p>
              <p class="mt-1 text-[15px] font-bold tabular-nums text-slate-800">
                {{ getPlanSummary(p.id).active }}
              </p>
            </div>
            <div class="px-1">
              <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Tổng đơn</p>
              <p class="mt-1 text-[15px] font-bold tabular-nums text-slate-800">
                {{ getPlanSummary(p.id).total }}
              </p>
            </div>
            <div class="px-1">
              <p class="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Doanh thu</p>
              <p class="mt-1 text-[15px] font-bold tabular-nums text-slate-900">
                {{ formatRevenue(getPlanSummary(p.id).revenue) }}
              </p>
            </div>
          </div>
        </div>

        <!-- Footer của Card: Mini active progress bar + Nút xem chi tiết -->
        <div class="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <div class="flex items-center gap-2">
            <div class="h-1.5 w-14 overflow-hidden rounded-full bg-slate-100">
              <div
                class="h-full rounded-full bg-[#2a78d6] transition-all duration-500"
                :style="{
                  width: `${
                    getPlanSummary(p.id).total > 0
                      ? Math.round((getPlanSummary(p.id).active / getPlanSummary(p.id).total) * 100)
                      : 0
                  }%`
                }"
              />
            </div>
            <span class="text-[11px] font-medium text-slate-500">
              Active:
              <strong class="font-semibold tabular-nums text-slate-800">
                {{
                  getPlanSummary(p.id).total > 0
                    ? Math.round((getPlanSummary(p.id).active / getPlanSummary(p.id).total) * 100)
                    : 0
                }}%
              </strong>
            </span>
          </div>

          <span
            class="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition-colors group-hover:text-[#2a78d6]"
          >
            Xem chi tiết
            <ArrowRight class="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </div>

    <!-- Phân trang chọn gói -->
    <div v-if="planTotalPages > 1" class="flex items-center justify-end gap-1 pt-2">
      <button
        type="button"
        class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-[#536a8d] disabled:opacity-40"
        :disabled="planPage <= 1"
        @click="planPage--"
      >
        <ChevronLeft class="h-4 w-4" />
      </button>
      <template v-for="(p, idx) in planPageNumbers" :key="idx">
        <span v-if="p === 'ellipsis'" class="px-1 text-xs text-[#8298b8]">…</span>
        <button
          v-else
          type="button"
          class="inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg px-2 text-xs font-semibold"
          :class="p === planPage ? 'bg-[#2a78d6] text-white' : 'text-[#536a8d] hover:bg-slate-100'"
          @click="planPage = p"
        >
          {{ p }}
        </button>
      </template>
      <button
        type="button"
        class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-[#536a8d] disabled:opacity-40"
        :disabled="planPage >= planTotalPages"
        @click="planPage++"
      >
        <ChevronRight class="h-4 w-4" />
      </button>
    </div>
  </div>
</template>
