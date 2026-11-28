<script setup lang="ts">
/**
 * UsersListView — master user directory cho admin (/admin/users).
 *
 * Layout: dashboard-style header, filter panel, user list and pagination.
 *
 * Accent: dashboard navy/blue with semantic role and status colors.
 */
import { onMounted, ref, computed, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useAdminUsersStore } from '@stores/adminUsers';
import { adminUserApi } from '@/services/adminUser.api';
import { useToastStore } from '@stores/toast';
import UserStatusBadge from '@components/admin/UserStatusBadge.vue';
import RoleBadge from '@components/admin/RoleBadge.vue';
import AdminPagination from '@components/admin/AdminPagination.vue';
import AdminActionMenu from '@components/admin/AdminActionMenu.vue';
import UserViewModal from '@components/admin/UserViewModal.vue';
import UserEditModal from '@components/admin/UserEditModal.vue';
import ConfirmModal from '@components/common/ConfirmModal.vue';
import {
  Search, Inbox, RefreshCw, ChevronDown, X, Download, Loader2,
  Mail, Activity, UserCheck,
} from 'lucide-vue-next';
import {
  formatDate, relativeTime, initialsFromName, roleLabel, userStatusLabel,
  type UserRole, type UserStatus,
} from '@/utils/format';
import type { User } from '@stores/auth';

const store = useAdminUsersStore();
const toast = useToastStore();
const { paged, loading, error, page, pageSize, total, counts, filters } = storeToRefs(store);

onMounted(() => {
  if (store.users.length === 0) store.fetchUsers();
  store.fetchCounts();
});

/* ============================================================================
 * Counts fallback
 * ==========================================================================*/
const EMPTY_COUNTS = {
  total: 0,
  byRole: { candidate: 0, employer: 0, admin: 0 } as Record<string, number>,
  byStatus: { active: 0, suspended: 0, pending: 0, banned: 0 } as Record<string, number>,
};
const safeCounts = computed(() => counts.value ?? EMPTY_COUNTS);

/* ============================================================================
 * Search debounce
 * ==========================================================================*/
const SEARCH_DEBOUNCE_MS = 400;
const searchInput = ref<string>(filters.value.q);
let searchTimeout: ReturnType<typeof setTimeout> | null = null;

watch(searchInput, (newQ) => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    searchTimeout = null;
    store.setFilter('q', newQ);
  }, SEARCH_DEBOUNCE_MS);
});
watch(() => filters.value.q, (newQ) => {
  if (searchInput.value !== newQ) searchInput.value = newQ;
});

/* ============================================================================
 * Date range filter (server-side để pagination và tổng số khớp bộ lọc)
 * ==========================================================================*/
type DateRange = 'all' | 'today' | '7d' | '30d';
const dateRange = computed<DateRange>(() => filters.value.createdWithin);

/* ============================================================================
 * Toolbar dropdowns
 * ==========================================================================*/
const roleOptions: { value: UserRole | 'all'; label: string }[] = [
  { value: 'all', label: 'Tất cả vai trò' },
  { value: 'candidate', label: 'Ứng viên' },
  { value: 'employer', label: 'Nhà tuyển dụng' },
  { value: 'admin', label: 'Quản trị viên' },
];
const dateRangeOptions: { value: DateRange; label: string }[] = [
  { value: 'all', label: 'Tất cả thời gian' },
  { value: 'today', label: 'Hôm nay' },
  { value: '7d', label: '7 ngày qua' },
  { value: '30d', label: '30 ngày qua' },
];
const sortOptions: { value: 'newest' | 'oldest' | 'name-asc' | 'name-desc' | 'recently-active'; label: string }[] = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'name-asc', label: 'Tên A → Z' },
  { value: 'name-desc', label: 'Tên Z → A' },
  { value: 'recently-active', label: 'Hoạt động gần nhất' },
];

const openDropdown = ref<'role' | 'date' | 'sort' | null>(null);
function toggleDropdown(name: 'role' | 'date' | 'sort'): void {
  openDropdown.value = openDropdown.value === name ? null : name;
}
function closeDropdowns(): void { openDropdown.value = null; }
function selectRole(value: string): void {
  store.setFilter('role', value as UserRole | 'all');
  closeDropdowns();
}
function selectDate(value: DateRange): void {
  store.setFilter('createdWithin', value);
  closeDropdowns();
}
function selectSort(value: string): void {
  store.setFilter('sort', value as 'newest' | 'oldest' | 'name-asc' | 'name-desc' | 'recently-active');
  closeDropdowns();
}
function currentLabel(name: 'role' | 'date' | 'sort'): string {
  if (name === 'role') return roleOptions.find(o => o.value === filters.value.role)?.label ?? '';
  if (name === 'date') return dateRangeOptions.find(o => o.value === dateRange.value)?.label ?? '';
  return sortOptions.find(o => o.value === filters.value.sort)?.label ?? '';
}
function hasActiveFilter(): boolean {
  return filters.value.q !== '' || filters.value.role !== 'all' || filters.value.status !== 'all'
    || dateRange.value !== 'all' || filters.value.sort !== 'newest';
}

/* ============================================================================
 * Status filter pills (5 status: all + 4 statuses)
 * ==========================================================================*/
const statusTabs: { value: UserStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'pending', label: 'Chờ kích hoạt' },
  { value: 'suspended', label: 'Tạm khoá' },
  { value: 'banned', label: 'Đã cấm' },
];
const statusTabCount = (status: UserStatus | 'all'): number => {
  if (status === 'all') return safeCounts.value.total;
  return safeCounts.value.byStatus[status] ?? 0;
};

/* ============================================================================
 * Card visual helpers
 * ==========================================================================*/

/** Keep user avatars within the dashboard's navy and blue palette. */
function userGradient(email: string | null | undefined): string {
  if (!email) return 'linear-gradient(135deg, #192a56 0%, #2563eb 100%)';
  const palette: [string, string][] = [
    ['#192a56', '#2563eb'],
    ['#1e3a8a', '#3b82f6'],
    ['#1d4ed8', '#60a5fa'],
    ['#334155', '#2563eb'],
  ];
  let hash = 0;
  for (let i = 0; i < email.length; i++) {
    hash = email.charCodeAt(i) + ((hash << 5) - hash);
  }
  const [c1, c2] = palette[Math.abs(hash) % palette.length];
  return `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`;
}

/** Dot color cho status filter pill. */
function statusDotColor(status: UserStatus | 'all'): string {
  switch (status) {
    case 'all':       return 'bg-slate-400';
    case 'active':    return 'bg-emerald-500';
    case 'pending':   return 'bg-slate-400';
    case 'suspended': return 'bg-amber-500';
    case 'banned':    return 'bg-red-500';
  }
}

/* ============================================================================
 * The server applies all filters before pagination.
 * ==========================================================================*/
const displayedUsers = computed(() => paged.value);

/* ============================================================================
 * Action menu + status change
 * ==========================================================================*/
type ActionItem = { label?: string; onClick?: () => void; tone?: 'default' | 'danger'; disabled?: boolean; separator?: boolean };
type PendingAction = { user: User; targetStatus: UserStatus } | null;
const pendingAction = ref<PendingAction>(null);

function askStatusChange(u: User, targetStatus: UserStatus): void {
  pendingAction.value = { user: u, targetStatus };
}

const viewUserId = ref<string | null>(null);
const editUserId = ref<string | null>(null);
function openViewModal(userId: string): void { viewUserId.value = userId; }
function openEditModal(userId: string): void { editUserId.value = userId; }
function onUserSaved(): void {
  store.refetch();
  store.fetchCounts();
}

/* ============================================================================
 * Export CSV
 * ==========================================================================*/
const exporting = ref(false);

async function exportToExcel(): Promise<void> {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const res = await adminUserApi.list({
      page: 1,
      limit: 1000,
      q: filters.value.q || undefined,
      role: filters.value.role !== 'all' ? filters.value.role : undefined,
      status: filters.value.status !== 'all' ? filters.value.status : undefined,
      sort: filters.value.sort,
      createdWithin: filters.value.createdWithin !== 'all' ? filters.value.createdWithin : undefined,
    });
    downloadCSV(res.data);
    toast.success(`Đã xuất ${res.data.length} người dùng ra file CSV`);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    toast.error(`Xuất thất bại: ${msg}`);
  } finally {
    exporting.value = false;
  }
}

function downloadCSV(users: User[]): void {
  if (users.length === 0) {
    toast.info('Không có dữ liệu để xuất');
    return;
  }
  const headers = ['Email', 'Họ tên', 'Vai trò', 'Trạng thái', 'Email xác thực', 'Ngày tham gia', 'Đăng nhập gần nhất'];
  const rows = users.map((u) => [
    u.email,
    u.fullName ?? '',
    roleLabel(u.role as UserRole),
    userStatusLabel(u.status),
    u.emailVerifiedAt ? 'Đã xác thực' : 'Chưa xác thực',
    formatDate(u.createdAt),
    u.lastLoginAt ? relativeTime(u.lastLoginAt) : 'Chưa đăng nhập',
  ]);
  const escape = (val: string): string => {
    if (/[",\n\r]/.test(val)) {
      return `"${val.replace(/"/g, '""')}"`;
    }
    return val;
  };
  const bom = '﻿';
  const csv = [headers, ...rows]
    .map((row) => row.map((v) => escape(String(v))).join(','))
    .join('\r\n');
  const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `users-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildActions(u: User): ActionItem[] {
  const items: ActionItem[] = [];
  items.push({ label: 'Xem người dùng', onClick: () => openViewModal(u.id) });
  items.push({ label: 'Chỉnh sửa', onClick: () => openEditModal(u.id) });
  items.push({ separator: true });
  const statusItems: { status: UserStatus; label: string }[] = [
    { status: 'active', label: 'Kích hoạt' },
    { status: 'suspended', label: 'Tạm khóa' },
    { status: 'pending', label: 'Chờ kích hoạt' },
    { status: 'banned', label: 'Cấm' },
  ];
  for (const s of statusItems) {
    const isCurrent = u.status === s.status;
    items.push({
      label: isCurrent ? `${s.label} (hiện tại)` : s.label,
      onClick: () => askStatusChange(u, s.status),
      disabled: isCurrent,
      tone: s.status === 'banned' ? 'danger' : 'default',
    });
  }
  return items;
}

const STATUS_META: Record<UserStatus, { title: string; verb: string; msg: string }> = {
  active: { title: 'Kích hoạt tài khoản', verb: 'Kích hoạt', msg: 'Tài khoản sẽ hoạt động trở lại và có thể đăng nhập.' },
  suspended: { title: 'Tạm khoá tài khoản', verb: 'Tạm khoá', msg: 'Người dùng sẽ không thể đăng nhập cho đến khi được kích hoạt lại.' },
  pending: { title: 'Chuyển về chờ kích hoạt', verb: 'Chờ kích hoạt', msg: 'Tài khoản sẽ về trạng thái chờ xác minh.' },
  banned: { title: 'Cấm tài khoản', verb: 'Cấm', msg: 'Người dùng sẽ bị cấm đăng nhập vĩnh viễn cho đến khi admin kích hoạt lại.' },
};

const confirmTitle = computed<string>(() => pendingAction.value ? STATUS_META[pendingAction.value.targetStatus].title : '');
const confirmMessage = computed<string>(() => {
  const a = pendingAction.value;
  return a ? `${STATUS_META[a.targetStatus].msg} — Tài khoản: ${a.user.email}` : '';
});
const confirmButtonText = computed<string>(() => pendingAction.value ? STATUS_META[pendingAction.value.targetStatus].verb : 'Xác nhận');
const confirmVariant = computed<'default' | 'danger'>(() => {
  const a = pendingAction.value;
  return a && (a.targetStatus === 'suspended' || a.targetStatus === 'banned') ? 'danger' : 'default';
});

async function performConfirm(): Promise<void> {
  const a = pendingAction.value;
  if (!a) return;
  await store.changeStatus(a.user.id, a.targetStatus);
  pendingAction.value = null;
}
function closeConfirm(): void { pendingAction.value = null; }

/* ============================================================================
 * Empty state — resetFilters
 * ==========================================================================*/
function clearAllFilters(): void {
  store.resetFilters();
  searchInput.value = '';
}

const isEmpty = computed(() => !loading.value && displayedUsers.value.length === 0);
</script>

<template>
  <div class="min-h-screen bg-[#f4f6fb] font-sans text-[#1e293b]">
    <div v-if="openDropdown" class="fixed inset-0 z-10" @click="closeDropdowns" />

    <header class="relative z-20 flex items-center justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4 shadow-[0_1px_6px_rgba(0,0,0,0.04)] sm:px-6">
      <div class="min-w-0">
        <h1 class="text-xl font-black leading-tight tracking-tight text-[#192a56]">
          QUẢN LÝ NGƯỜI DÙNG
        </h1>
        <p class="mt-0.5 text-xs font-medium text-slate-500">
          Danh sách tài khoản và trạng thái hoạt động trên JobMatch VN
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2.5">
        <button
          type="button"
          title="Làm mới danh sách"
          aria-label="Làm mới danh sách"
          :disabled="loading"
          class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-blue-600 disabled:opacity-50"
          @click="store.refetch()"
        >
          <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': loading }" />
        </button>
        <button
          type="button"
          :disabled="exporting"
          class="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#192a56] px-3 text-xs font-bold text-white transition hover:bg-blue-800 disabled:opacity-50"
          @click="exportToExcel"
        >
          <Loader2 v-if="exporting" class="h-3.5 w-3.5 animate-spin" />
          <Download v-else class="h-3.5 w-3.5" />
          <span class="hidden sm:inline">{{ exporting ? 'Đang xuất...' : 'Xuất CSV' }}</span>
        </button>
      </div>
    </header>

    <main class="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-5 lg:p-6">
      <section class="space-y-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] sm:p-5">
        <div>
          <h2 class="text-base font-black tracking-tight text-slate-900">Tất cả tài khoản</h2>
          <p class="mt-0.5 text-xs font-medium text-slate-500">Tìm kiếm, lọc và quản lý trạng thái người dùng</p>
        </div>

        <!-- Status filter pills -->
        <div class="-mx-1 overflow-x-auto px-1">
          <div class="flex min-w-max items-center gap-2 pb-1 sm:flex-wrap sm:min-w-0 sm:pb-0">
          <button
            v-for="t in statusTabs"
            :key="t.value"
            type="button"
            class="group inline-flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition"
            :class="filters.status === t.value
              ? 'border-[#192a56] bg-[#192a56] text-white shadow-sm'
              : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700'"
            @click="store.setFilter('status', t.value)"
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="filters.status === t.value ? 'bg-white' : statusDotColor(t.value)"
            />
            <span>{{ t.label }}</span>
            <span
              class="rounded-lg px-1.5 py-0.5 text-[11px] tabular-nums"
              :class="filters.status === t.value
                ? 'bg-white/20 text-white'
                : 'bg-white text-slate-600 group-hover:bg-blue-100 group-hover:text-blue-700'"
            >
              {{ statusTabCount(t.value) }}
            </span>
          </button>
        </div>
      </div>

      <!-- Search and filters -->
      <div class="flex flex-col gap-3 border-t border-slate-100 pt-4 lg:flex-row lg:items-center lg:justify-between">
        <div class="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <!-- Search -->
          <div class="relative sm:max-w-xs sm:flex-1">
            <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              v-model="searchInput"
              type="search"
              placeholder="Tìm kiếm theo tên hoặc email..."
              class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 transition focus:border-blue-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <!-- Role filter -->
          <div class="relative">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition"
              :class="filters.role !== 'all'
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'"
              @click="toggleDropdown('role')"
            >
              {{ currentLabel('role') }}
              <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
            </button>
            <div
              v-if="openDropdown === 'role'"
              class="absolute left-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in roleOptions"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                :class="filters.role === o.value ? 'font-bold text-blue-700' : ''"
                @click="selectRole(o.value)"
              >{{ o.label }}</button>
            </div>
          </div>
          <!-- Date range filter -->
          <div class="relative">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition"
              :class="dateRange !== 'all'
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'"
              @click="toggleDropdown('date')"
            >
              {{ currentLabel('date') }}
              <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
            </button>
            <div
              v-if="openDropdown === 'date'"
              class="absolute left-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in dateRangeOptions"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                :class="dateRange === o.value ? 'font-bold text-blue-700' : ''"
                @click="selectDate(o.value)"
              >{{ o.label }}</button>
            </div>
          </div>
          <!-- Sort -->
          <div class="relative">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50"
              @click="toggleDropdown('sort')"
            >
              {{ currentLabel('sort') }}
              <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
            </button>
            <div
              v-if="openDropdown === 'sort'"
              class="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in sortOptions"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                :class="filters.sort === o.value ? 'font-bold text-blue-700' : ''"
                @click="selectSort(o.value)"
              >{{ o.label }}</button>
            </div>
          </div>
        </div>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-blue-700 transition-all duration-150 hover:bg-blue-50"
          :class="hasActiveFilter()
            ? 'opacity-100 pointer-events-auto'
            : 'pointer-events-none opacity-0 select-none'"
          :aria-hidden="!hasActiveFilter()"
          :tabindex="hasActiveFilter() ? 0 : -1"
          @click="clearAllFilters()"
        >
          <X class="h-3 w-3" />
          Xoá bộ lọc
        </button>
      </div>
      </section>

      <!-- ===== USER LIST ===== -->
      <!-- Loading skeleton -->
      <div v-if="loading && displayedUsers.length === 0" class="space-y-3">
        <div
          v-for="i in 6"
          :key="i"
          class="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
        >
          <div class="flex items-center gap-4">
            <div class="h-12 w-12 shrink-0 animate-pulse rounded-xl bg-slate-100 sm:h-14 sm:w-14" />
            <div class="flex-1 space-y-2">
              <div class="h-4 w-44 animate-pulse rounded bg-slate-100" />
              <div class="h-3 w-64 animate-pulse rounded bg-slate-100" />
            </div>
            <div class="hidden gap-2 sm:flex">
              <div class="h-5 w-16 animate-pulse rounded-full bg-slate-100" />
              <div class="h-5 w-20 animate-pulse rounded-full bg-slate-100" />
            </div>
            <div class="h-7 w-7 animate-pulse rounded-full bg-slate-100" />
          </div>
        </div>
      </div>

      <!-- Error -->
      <div
        v-else-if="error"
        class="flex flex-col items-center justify-center gap-3 rounded-2xl border border-red-100 bg-red-50/50 px-6 py-16 text-center"
      >
        <p class="text-sm font-medium text-red-600">{{ error }}</p>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-full bg-red-600 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-red-700"
          @click="store.refetch()"
        >Thử lại</button>
      </div>

      <!-- Empty -->
      <div
        v-else-if="isEmpty"
        class="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-20 text-center shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
      >
        <div class="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50">
          <Inbox class="h-7 w-7 text-blue-600" />
        </div>
        <p class="text-base font-bold text-slate-900">Không tìm thấy người dùng</p>
        <p class="text-sm text-slate-500">Thử thay đổi bộ lọc hoặc từ khoá tìm kiếm.</p>
        <button
          type="button"
          class="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700 transition hover:bg-blue-100"
          :class="hasActiveFilter()
            ? 'opacity-100 pointer-events-auto'
            : 'pointer-events-none opacity-0 select-none'"
          :aria-hidden="!hasActiveFilter()"
          :tabindex="hasActiveFilter() ? 0 : -1"
          @click="clearAllFilters()"
        >
          <X class="h-3.5 w-3.5" />
          Xoá bộ lọc
        </button>
      </div>

      <!-- User cards -->
      <div v-else class="space-y-3">
        <article
          v-for="u in displayedUsers"
          :key="u.id"
          class="group relative flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md sm:gap-4 sm:p-5"
        >
          <!-- Avatar -->
          <div
            class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-sm sm:h-14 sm:w-14"
            :style="{ background: userGradient(u.email) }"
          >
            {{ initialsFromName(u.fullName, u.email) }}
          </div>

          <!-- User info (trái) -->
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-bold text-slate-900 sm:text-base">
              {{ u.fullName || u.email.split('@')[0] }}
            </p>
            <p class="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
              <Mail class="h-3 w-3 shrink-0" />
              <span class="truncate">{{ u.email }}</span>
            </p>
            <div class="mt-1.5 hidden items-center gap-3 text-[11px] text-slate-500 sm:flex">
              <span class="flex items-center gap-1">
                <UserCheck class="h-3 w-3" />
                Tham gia {{ formatDate(u.createdAt) }}
              </span>
              <span class="flex items-center gap-1">
                <Activity class="h-3 w-3" />
                {{ u.lastLoginAt ? relativeTime(u.lastLoginAt) : 'Chưa đăng nhập' }}
              </span>
              <span class="flex items-center gap-1">
                {{ u.emailVerifiedAt ? 'Email đã xác thực' : 'Email chưa xác thực' }}
              </span>
            </div>
          </div>

          <!-- Role + Status (phải, chỉ trên sm+) -->
          <div class="hidden shrink-0 items-center gap-1.5 sm:flex">
            <RoleBadge :role="u.role" />
            <UserStatusBadge :status="u.status" />
          </div>

          <!-- Mobile: status badge dưới tên (absolute top-right) -->
          <div class="absolute right-14 top-3 flex shrink-0 items-center gap-1 sm:hidden">
            <UserStatusBadge :status="u.status" />
          </div>

          <!-- Action menu -->
          <div class="shrink-0">
            <AdminActionMenu :actions="buildActions(u)" />
          </div>
        </article>
      </div>

      <!-- ===== PAGINATION ===== -->
      <div
        v-if="!loading && !error && total > 0"
        class="rounded-2xl border border-slate-100 bg-white px-2 py-1 shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
      >
        <AdminPagination
          :page="page"
          :page-size="pageSize"
          :total="total"
          @update:page="store.goToPage($event)"
        />
      </div>
      </main>

    <!-- Confirm modal -->
    <ConfirmModal
      :open="pendingAction !== null"
      :variant="confirmVariant"
      :title="confirmTitle"
      :message="confirmMessage"
      :confirm-text="confirmButtonText"
      cancel-text="Huỷ"
      @update:open="(v) => { if (!v) closeConfirm() }"
      @confirm="performConfirm"
    />

    <!-- View modal -->
    <UserViewModal
      :open="viewUserId !== null"
      :user-id="viewUserId"
      @update:open="(v) => { if (!v) viewUserId = null }"
    />

    <!-- Edit modal -->
    <UserEditModal
      :open="editUserId !== null"
      :user-id="editUserId"
      @update:open="(v) => { if (!v) editUserId = null }"
      @saved="onUserSaved"
    />
  </div>
</template>
