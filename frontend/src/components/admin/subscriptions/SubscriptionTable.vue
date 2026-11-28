<script setup lang="ts">
import { computed } from 'vue';
import {
  Loader2,
  Calendar,
  CalendarClock,
  Ban,
  ChevronLeft,
  ChevronRight,
} from 'lucide-vue-next';
import type { Plan } from '@/types/plan';
import type { SubscriptionHistoryItem, SubscriptionStatus } from '@/types/billing';
import type { ViewMode, PickerUser } from '@/types/adminSubscription';
import {
  avatarColor,
  formatDateShort,
  daysLeft,
  priceOrFree,
  cycleText,
  buildPageNumbers,
} from '@/utils/format';
import { STATUS_TABS, STATUS_META } from '@/constants/subscription';

const props = withDefaults(
  defineProps<{
    viewMode: ViewMode;
    selectedPlan: Plan | null;
    selectedUser: PickerUser | null;
    rows: SubscriptionHistoryItem[];
    tableLoading?: boolean;
    statusFilter: 'all' | SubscriptionStatus;
    tablePage: number;
    tableTotalPages: number;
    tableTotal: number;
    tableFrom: number;
    tableTo: number;
    togglingId?: string | null;
  }>(),
  {
    tableLoading: false,
    togglingId: null,
  },
);

const emit = defineEmits<{
  (e: 'update:statusFilter', status: 'all' | SubscriptionStatus): void;
  (e: 'page-change', page: number): void;
  (e: 'drilldown-user', row: SubscriptionHistoryItem): void;
  (e: 'drilldown-plan', planId: string, fallbackRow?: SubscriptionHistoryItem): void;
  (e: 'toggle-auto-renew', row: SubscriptionHistoryItem): void;
  (e: 'open-renew', row: SubscriptionHistoryItem): void;
  (e: 'ask-cancel', row: SubscriptionHistoryItem): void;
}>();

const pageNumbers = computed(() =>
  buildPageNumbers(props.tableTotalPages, props.tablePage),
);

function goToPage(p: number) {
  if (p < 1 || p > props.tableTotalPages || p === props.tablePage || props.tableLoading) return;
  emit('page-change', p);
}
</script>

<template>
  <div>
    <!-- Thanh lọc trạng thái cho bảng Subscription -->
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p class="text-xs font-medium text-[#536a8d]">
        <template v-if="viewMode === 'all'">
          Hiển thị danh sách đơn mới nhất — có thể <strong>Gia hạn / Huỷ</strong> trực tiếp hoặc bấm vào tên để lọc
        </template>
        <template v-else-if="viewMode === 'plan' && selectedPlan">
          Danh sách người dùng đã đăng ký <strong>{{ selectedPlan.name }}</strong> ({{ tableTotal }} đơn)
        </template>
        <template v-else-if="viewMode === 'user' && selectedUser">
          Lịch sử các gói đã đăng ký của <strong>{{ selectedUser.fullName ?? selectedUser.email }}</strong> ({{ tableTotal }} đơn)
        </template>
      </p>

      <div class="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
        <button
          v-for="tab in STATUS_TABS"
          :key="tab.key"
          type="button"
          class="rounded-lg px-3 py-1.5 text-xs font-medium transition"
          :class="
            statusFilter === tab.key
              ? 'bg-white text-[#17243a] shadow-sm font-semibold'
              : 'text-[#536a8d] hover:text-[#17243a]'
          "
          @click="emit('update:statusFilter', tab.key)"
        >
          {{ tab.label }}
        </button>
      </div>
    </div>
    <p class="mt-2 text-[11px] text-amber-700">
      Cờ autoRenew hiện chỉ được lưu trong dữ liệu subscription; hệ thống chưa tự động thu tiền hoặc gia hạn.
    </p>

    <!-- Bảng dữ liệu Subscription (Kèm cột Tự gia hạn + Thao tác Gia hạn / Huỷ) -->
    <div class="relative overflow-x-auto mt-4">
      <div
        v-if="tableLoading"
        class="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/60 backdrop-blur-[1px]"
      >
        <Loader2 class="h-5 w-5 animate-spin text-[#2a78d6]" />
      </div>

      <table class="w-full min-w-[820px] text-sm">
        <thead>
          <tr class="border-b border-gray-100 text-left text-[11px] uppercase tracking-wider text-[#8298b8]">
            <th class="py-3 pr-4 font-semibold">Người dùng</th>
            <th class="py-3 pr-4 font-semibold">Gói dịch vụ</th>
            <th class="py-3 pr-4 font-semibold">Giá trị</th>
            <th class="py-3 pr-4 font-semibold">Thời hạn</th>
            <th class="py-3 pr-4 font-semibold">Trạng thái</th>
            <th class="py-3 pr-4 text-center font-semibold">Cờ tự gia hạn</th>
            <th class="py-3 text-right font-semibold">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!tableLoading && rows.length === 0">
            <td colspan="7" class="py-12 text-center text-sm text-[#8298b8]">
              Không có gói đăng ký nào phù hợp với bộ lọc.
            </td>
          </tr>
          <tr
            v-for="(row, rIdx) in rows"
            :key="row.id"
            class="anim-row border-b border-gray-50 transition hover:bg-slate-50/70 last:border-0"
            :style="{ animationDelay: `${rIdx * 35}ms` }"
          >
            <!-- Người dùng (bấm để xem chi tiết & sơ đồ của User này) -->
            <td class="py-3.5 pr-4">
              <button
                type="button"
                class="group flex items-center gap-3 text-left"
                title="Bấm để xem thống kê & toàn bộ gói của người dùng này"
                @click="emit('drilldown-user', row)"
              >
                <img
                  v-if="row.userAvatarUrl"
                  :src="row.userAvatarUrl"
                  :alt="row.userFullName ?? 'user'"
                  class="h-9 w-9 shrink-0 rounded-xl object-cover"
                />
                <span
                  v-else
                  class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold text-white"
                  :style="{ background: avatarColor(row.userEmail ?? row.userId) }"
                >
                  {{ (row.userFullName ?? row.userEmail ?? 'U').slice(0, 1).toUpperCase() }}
                </span>
                <span class="min-w-0">
                  <span
                    class="block truncate text-[13.5px] font-semibold text-[#17243a] group-hover:text-[#2a78d6] group-hover:underline"
                  >
                    {{ row.userFullName ?? 'Không tên' }}
                  </span>
                  <span class="block truncate text-[11.5px] text-[#8298b8]">
                    {{ row.userEmail ?? row.userId.slice(0, 8) }}
                  </span>
                </span>
              </button>
            </td>

            <!-- Gói dịch vụ (bấm để xem chi tiết & sơ đồ của Gói này) -->
            <td class="py-3.5 pr-4">
              <button
                type="button"
                class="group text-left"
                title="Bấm để xem thống kê & danh sách người đăng ký gói này"
                @click="emit('drilldown-plan', row.planId, row)"
              >
                <span
                  class="block text-[13.5px] font-semibold text-[#17243a] group-hover:text-[#2a78d6] group-hover:underline"
                >
                  {{ row.planName }}
                </span>
                <span class="mt-0.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#536a8d]">
                  {{ row.planCode }}
                </span>
              </button>
            </td>

            <!-- Giá trị + Chu kỳ -->
            <td class="whitespace-nowrap py-3.5 pr-4">
              <span class="block font-semibold tabular-nums text-[#17243a]">
                {{ priceOrFree(row.paidAmountVnd ?? row.priceVnd) }}
              </span>
              <span class="text-[11px] text-[#8298b8]">
                {{ cycleText(row.planDurationDays) }}
              </span>
            </td>

            <!-- Thời hạn + số ngày còn lại -->
            <td class="whitespace-nowrap py-3.5 pr-4 text-[12.5px] text-[#536a8d]">
              <div class="inline-flex items-center gap-1.5 tabular-nums">
                <Calendar class="h-3.5 w-3.5 text-[#94a3b8]" />
                {{ formatDateShort(row.startedAt) }} → {{ formatDateShort(row.expiresAt) }}
              </div>
              <div v-if="daysLeft(row) !== null" class="mt-0.5 text-[11px] font-medium text-emerald-600">
                Còn {{ daysLeft(row) }} ngày
              </div>
            </td>

            <!-- Trạng thái -->
            <td class="whitespace-nowrap py-3.5 pr-4">
              <span
                class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
                :class="STATUS_META[row.status]?.cls"
              >
                <span class="h-1.5 w-1.5 rounded-full" :class="STATUS_META[row.status]?.dot" />
                {{ STATUS_META[row.status]?.label }}
              </span>
            </td>

            <!-- Tự động gia hạn (chỉ khả dụng khi gói đang active) -->
            <td class="whitespace-nowrap py-3.5 pr-4 text-center">
              <button
                type="button"
                role="switch"
                :aria-checked="row.autoRenew"
                :disabled="togglingId === row.id || row.status !== 'active'"
                class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                :class="row.autoRenew ? 'bg-[#2a78d6]' : 'bg-gray-200'"
                :title="row.status !== 'active' ? 'Chỉ bật được khi gói đang chạy' : 'Chỉ đổi cờ autoRenew; chưa tự động thu tiền/gia hạn'"
                @click="emit('toggle-auto-renew', row)"
              >
                <span
                  class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform"
                  :class="row.autoRenew ? 'translate-x-4' : 'translate-x-0'"
                />
              </button>
            </td>

            <!-- Thao tác: Gia hạn / Kích hoạt lại / Huỷ -->
            <td class="whitespace-nowrap py-3.5 text-right">
              <div class="inline-flex items-center justify-end gap-1.5">
                <!-- Đang chạy: Gia hạn thêm hạn -->
                <button
                  v-if="row.status === 'active'"
                  type="button"
                  class="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50/80 px-2.5 text-xs font-semibold text-[#1d4ed8] transition hover:bg-blue-100/80"
                  title="Gia hạn thêm thời gian cho gói này"
                  @click="emit('open-renew', row)"
                >
                  <CalendarClock class="h-3.5 w-3.5" />
                  Gia hạn
                </button>

                <!-- Hết hạn: Kích hoạt lại -->
                <button
                  v-else-if="row.status === 'expired'"
                  type="button"
                  class="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
                  title="Kích hoạt lại gói này cho người dùng"
                  @click="emit('open-renew', row)"
                >
                  <CalendarClock class="h-3.5 w-3.5" />
                  Kích hoạt lại
                </button>

                <!-- Đã huỷ: Không thể khôi phục (terminal state theo backend) -->
                <span
                  v-else-if="row.status === 'cancelled'"
                  class="inline-block px-2 text-xs font-medium text-slate-400 italic"
                  title="Gói đã huỷ không thể kích hoạt lại theo quy định hệ thống"
                >
                  Đã đóng
                </span>

                <!-- Huỷ gói (chỉ khả dụng khi đang active hoặc pending) -->
                <button
                  v-if="row.status === 'active' || row.status === 'pending'"
                  type="button"
                  class="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 transition hover:bg-red-50"
                  title="Huỷ gói đăng ký này"
                  @click="emit('ask-cancel', row)"
                >
                  <Ban class="h-3.5 w-3.5" />
                  Huỷ
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Thanh phân trang gọn đẹp (Server-side Pagination) -->
    <div
      v-if="tableTotal > 0"
      class="flex flex-col items-center justify-between gap-3 border-t border-gray-100 pt-4 sm:flex-row mt-4"
    >
      <p class="text-xs text-[#8298b8]">
        Hiển thị
        <span class="font-semibold text-[#17243a]">{{ tableFrom }}–{{ tableTo }}</span>
        trong tổng số
        <span class="font-semibold text-[#17243a]">{{ tableTotal }}</span>
        bản ghi
      </p>

      <nav class="flex items-center gap-1" aria-label="Pagination">
        <button
          type="button"
          class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-[#536a8d] transition hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-transparent"
          :disabled="tablePage <= 1 || tableLoading"
          aria-label="Trang trước"
          @click="goToPage(tablePage - 1)"
        >
          <ChevronLeft class="h-4 w-4" />
        </button>

        <template v-for="(p, idx) in pageNumbers" :key="idx">
          <span
            v-if="p === 'ellipsis'"
            class="inline-flex h-8 w-7 items-center justify-center text-xs text-[#8298b8]"
          >
            …
          </span>
          <button
            v-else
            type="button"
            class="inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg px-2.5 text-xs font-semibold transition"
            :class="
              p === tablePage
                ? 'bg-[#2a78d6] text-white shadow-sm'
                : 'text-[#536a8d] hover:bg-slate-100 hover:text-[#17243a]'
            "
            :disabled="tableLoading"
            @click="goToPage(p)"
          >
            {{ p }}
          </button>
        </template>

        <button
          type="button"
          class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-[#536a8d] transition hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-transparent"
          :disabled="tablePage >= tableTotalPages || tableLoading"
          aria-label="Trang sau"
          @click="goToPage(tablePage + 1)"
        >
          <ChevronRight class="h-4 w-4" />
        </button>
      </nav>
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

.anim-row {
  animation: fadeSlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) both;
}
</style>
