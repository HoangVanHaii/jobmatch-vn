<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import type { SubscriptionHistoryItem } from '@/types/billing';
import type { PickerUser } from '@/types/adminSubscription';
import {
  avatarColor,
  formatRevenue,
  buildPageNumbers,
} from '@/utils/format';
import { ROLE_META } from '@/constants/subscription';

const props = withDefaults(
  defineProps<{
    users: PickerUser[];
    subs: SubscriptionHistoryItem[];
    loading?: boolean;
    userTotal: number;
    userPage: number;
    userTotalPages: number;
  }>(),
  {
    loading: false,
    userTotal: 0,
    userPage: 1,
    userTotalPages: 1,
  },
);

const emit = defineEmits<{
  (e: 'select', user: PickerUser): void;
  (e: 'update:page', page: number): void;
  (e: 'query-input', query: string): void;
  (e: 'update:role', role: 'all' | 'candidate' | 'employer' | 'admin'): void;
}>();

const userQuery = ref('');
const userRoleFilter = ref<'all' | 'candidate' | 'employer' | 'admin'>('all');
const userSubFilter = ref<'all' | 'has_sub'>('all');

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
function onQueryInput() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    emit('query-input', userQuery.value.trim());
  }, 300);
}

watch(userRoleFilter, (newRole) => {
  emit('update:role', newRole);
});

const userStatsMap = computed(() => {
  const map = new Map<
    string,
    { activeCount: number; totalCount: number; totalSpent: number; activePlanName: string | null }
  >();
  for (const s of props.subs) {
    const cur = map.get(s.userId) ?? {
      activeCount: 0,
      totalCount: 0,
      totalSpent: 0,
      activePlanName: null,
    };
    cur.totalCount += 1;
    if (s.status === 'active') {
      cur.activeCount += 1;
      if (!cur.activePlanName) cur.activePlanName = s.planName;
    }
    if (s.status !== 'pending' && s.status !== 'cancelled') {
      cur.totalSpent += Number(s.priceVnd);
    }
    map.set(s.userId, cur);
  }
  return map;
});

function getUserSummary(userId: string) {
  return userStatsMap.value.get(userId) ?? {
    activeCount: 0,
    totalCount: 0,
    totalSpent: 0,
    activePlanName: null,
  };
}

const displayPickerUsers = computed(() => {
  if (userSubFilter.value === 'all') return props.users;
  return props.users.filter((u) => getUserSummary(u.id).totalCount > 0);
});

const userPageNumbers = computed(() =>
  buildPageNumbers(props.userTotalPages, props.userPage),
);
</script>

<template>
  <div class="mt-5 space-y-5">
    <!-- Thanh công cụ tìm kiếm & bộ lọc vai trò + gói -->
    <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div class="relative flex-1 max-w-md">
        <Search class="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8298b8]" />
        <input
          v-model="userQuery"
          type="text"
          placeholder="Tìm theo họ tên hoặc email (gõ ít nhất 2 ký tự)..."
          class="h-10 w-full rounded-xl border border-gray-200 bg-slate-50/60 pl-10 pr-4 text-xs text-[#17243a] outline-none transition focus:border-[#2a78d6] focus:bg-white focus:ring-2 focus:ring-blue-100"
          @input="onQueryInput"
        />
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <!-- Lọc user có gói vs tất cả -->
        <div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            v-for="sf in [
              { key: 'all', label: 'Tất cả user' },
              { key: 'has_sub', label: 'Đã mua gói' },
            ] as const"
            :key="sf.key"
            type="button"
            class="rounded-lg px-2.5 py-1.5 text-xs font-medium transition"
            :class="
              userSubFilter === sf.key
                ? 'bg-white font-semibold text-[#17243a] shadow-sm'
                : 'text-[#536a8d] hover:text-[#17243a]'
            "
            @click="userSubFilter = sf.key"
          >
            {{ sf.label }}
          </button>
        </div>

        <!-- Lọc vai trò -->
        <div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <button
            v-for="rl in [
              { key: 'all', label: 'Tất cả vai trò' },
              { key: 'candidate', label: 'Ứng viên' },
              { key: 'employer', label: 'Nhà tuyển dụng' },
              { key: 'admin', label: 'Admin' },
            ] as const"
            :key="rl.key"
            type="button"
            class="rounded-lg px-2.5 py-1.5 text-xs font-medium transition"
            :class="
              userRoleFilter === rl.key
                ? 'bg-white font-semibold text-[#17243a] shadow-sm'
                : 'text-[#536a8d] hover:text-[#17243a]'
            "
            @click="userRoleFilter = rl.key"
          >
            {{ rl.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Loading -->
    <div v-if="loading" class="flex items-center justify-center py-16 text-xs text-[#8298b8]">
      <Loader2 class="mr-2 h-5 w-5 animate-spin text-[#2a78d6]" />
      Đang tải danh sách người dùng...
    </div>

    <!-- Không có kết quả -->
    <div v-else-if="displayPickerUsers.length === 0" class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-200 py-16 text-center">
      <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#2a78d6]">
        <Users class="h-6 w-6" />
      </div>
      <p class="mt-3 text-sm font-semibold text-[#17243a]">Không tìm thấy người dùng phù hợp</p>
      <p class="mt-1 text-xs text-[#8298b8]">Thử đổi từ khoá hoặc chọn bộ lọc "Tất cả user"</p>
    </div>

    <!-- Lưới thẻ Người dùng hiện đại (User Subscription Profile Cards) -->
    <div v-else class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
      <div
        v-for="u in displayPickerUsers"
        :key="u.id"
        class="group relative flex flex-col justify-between rounded-2xl border border-gray-200/90 bg-white p-4 shadow-[0_2px_8px_rgba(15,23,42,0.03)] transition-all duration-300 hover:-translate-y-1 hover:border-blue-300 hover:shadow-[0_12px_26px_rgba(37,99,235,0.10)] cursor-pointer text-left"
        @click="emit('select', u)"
      >
        <div>
          <!-- Header: Avatar + Họ tên + Email + Role badge -->
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <img
                v-if="u.avatarUrl"
                :src="u.avatarUrl"
                :alt="u.fullName ?? 'user'"
                class="h-11 w-11 shrink-0 rounded-xl object-cover shadow-sm"
              />
              <span
                v-else
                class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-sm"
                :style="{ background: avatarColor(u.email ?? u.id) }"
              >
                {{ (u.fullName ?? u.email ?? 'U').slice(0, 1).toUpperCase() }}
              </span>
              <div class="min-w-0">
                <h3 class="truncate text-[14.5px] font-bold text-[#17243a] transition-colors group-hover:text-[#2a78d6]">
                  {{ u.fullName ?? 'Chưa cập nhật tên' }}
                </h3>
                <p class="truncate text-xs text-[#8298b8]">
                  {{ u.email ?? u.id }}
                </p>
              </div>
            </div>

            <span
              class="rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold shrink-0"
              :class="ROLE_META[u.role]?.cls"
            >
              {{ ROLE_META[u.role]?.label }}
            </span>
          </div>

          <!-- Middle: Dải thông tin Subscription của User -->
          <div class="mt-3 flex items-center justify-between rounded-xl bg-slate-50/90 px-3 py-2 text-xs">
            <div class="min-w-0">
              <span
                v-if="getUserSummary(u.id).activeCount > 0"
                class="inline-flex items-center gap-1.5 font-semibold text-emerald-700 truncate"
              >
                <span class="h-2 w-2 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
                Đang dùng: {{ getUserSummary(u.id).activePlanName }}
              </span>
              <span
                v-else-if="getUserSummary(u.id).totalCount > 0"
                class="text-slate-600 font-medium"
              >
                Từng đăng ký {{ getUserSummary(u.id).totalCount }} gói
              </span>
              <span v-else class="text-[#94a3b8] italic">
                Chưa có subscription
              </span>
            </div>

            <span class="shrink-0 tabular-nums font-semibold text-[#17243a]">
              Chi tiêu:
              <span class="text-[#2a78d6]">
                {{ formatRevenue(getUserSummary(u.id).totalSpent) }}
              </span>
            </span>
          </div>
        </div>

        <!-- Footer: Tóm tắt đơn + Nút xem hồ sơ gói -->
        <div class="mt-3.5 flex items-center justify-between border-t border-gray-100 pt-2.5 text-xs text-[#8298b8]">
          <span>
            {{ getUserSummary(u.id).activeCount }} đang chạy · {{ getUserSummary(u.id).totalCount }} tổng đơn
          </span>

          <span
            class="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-[#1d4ed8] transition-colors group-hover:bg-[#2a78d6] group-hover:text-white"
          >
            Xem hồ sơ gói →
          </span>
        </div>
      </div>
    </div>

    <!-- Phân trang chọn người dùng -->
    <div v-if="userTotalPages > 1" class="flex items-center justify-between border-t border-gray-100 pt-3">
      <p class="text-xs text-[#8298b8]">
        Tổng cộng <span class="font-semibold text-[#17243a]">{{ userTotal }}</span> người dùng
      </p>
      <div class="flex items-center gap-1">
        <button
          type="button"
          class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-[#536a8d] disabled:opacity-40"
          :disabled="userPage <= 1"
          @click="emit('update:page', userPage - 1)"
        >
          <ChevronLeft class="h-4 w-4" />
        </button>
        <template v-for="(p, idx) in userPageNumbers" :key="idx">
          <span v-if="p === 'ellipsis'" class="px-1 text-xs text-[#8298b8]">…</span>
          <button
            v-else
            type="button"
            class="inline-flex h-8 min-w-[32px] items-center justify-center rounded-lg px-2 text-xs font-semibold"
            :class="p === userPage ? 'bg-[#2a78d6] text-white' : 'text-[#536a8d] hover:bg-slate-100'"
            @click="emit('update:page', p)"
          >
            {{ p }}
          </button>
        </template>
        <button
          type="button"
          class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-[#536a8d] disabled:opacity-40"
          :disabled="userPage >= userTotalPages"
          @click="emit('update:page', userPage + 1)"
        >
          <ChevronRight class="h-4 w-4" />
        </button>
      </div>
    </div>
  </div>
</template>

