<script setup lang="ts">
/**
 * CompaniesView — trang quản lý Công ty cho Admin (/admin/companies).
 *
 * Layout (card grid 2 cột — dashboard style):
 *   1. Header: title + export + refresh
 *   2. Filter panel: status counts, search, industry and size
 *   3. Toolbar: search + 2 filters (Lĩnh vực / Quy mô) + Xoá bộ lọc
 *   4. Company cards grid: 2 cột desktop, 1 mobile.
 *      Mỗi card có logo/avatar, email đại diện, số job, industry, website,
 *      sizeRange, status badge, action menu
 *   5. Pagination
 *
 * Color theme: dashboard navy/blue with semantic status colors.
 */
import { onMounted, ref, computed, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useAdminCompaniesStore } from '@stores/adminCompanies';
import { useToastStore } from '@stores/toast';
import CompanyStatusBadge from '@components/admin/CompanyStatusBadge.vue';
import AdminPagination from '@components/admin/AdminPagination.vue';
import AdminActionMenu from '@components/admin/AdminActionMenu.vue';
import CompanyViewModal from '@components/admin/CompanyViewModal.vue';
import ConfirmModal from '@components/common/ConfirmModal.vue';
import { adminCompanyApi } from '@/services/adminCompany.api';
import {
  Search, RefreshCw, ChevronDown, ChevronRight, X, Building2, Inbox, Globe,
  Users, Briefcase, Calendar, Download, Loader2, Mail
} from 'lucide-vue-next';
import { formatDate } from '@/utils/format';
import type { Company, CompanyStatus } from '@/types/company';

const store = useAdminCompaniesStore();
const toast = useToastStore();
const { paged, loading, error, page, pageSize, total, adminSummary, filters } = storeToRefs(store);

const exporting = ref(false);
async function exportCSV() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const params = {
      limit: 100,
      search: filters.value.search || undefined,
      industry: filters.value.industry !== 'all' ? filters.value.industry : undefined,
      sizeRange: filters.value.sizeRange !== 'all' ? filters.value.sizeRange : undefined,
      status: filters.value.status !== 'all' ? filters.value.status : undefined,
    };
    const firstPage = await adminCompanyApi.list({ ...params, page: 1 });
    const companies = [...firstPage.data];
    const pageCount = Math.ceil(firstPage.pagination.total / params.limit);
    for (let currentPage = 2; currentPage <= pageCount; currentPage++) {
      const res = await adminCompanyApi.list({ ...params, page: currentPage });
      companies.push(...res.data);
    }
    if (!companies.length) return toast.info('Không có dữ liệu');
    const bom = '\uFEFF';
    const escape = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const headers = ['Tên công ty', 'Email đại diện', 'Lĩnh vực', 'Quy mô', 'Trạng thái', 'Tổng tin', 'Đang tuyển', 'Website', 'Địa chỉ', 'Ngày tạo'];
    const rows = companies.map((c) => [
      c.name, c.email, c.industry, c.sizeRange, c.status, c.jobCount, c.liveJobCount, c.website,
      c.address ? [c.address.detail, c.address.district, c.address.city].filter(Boolean).join(', ') : '', 
      formatDate(c.createdAt)
    ]);
    const csv = [headers, ...rows].map(r => r.map(escape).join(',')).join('\r\n');
    const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    const objectUrl = URL.createObjectURL(blob);
    a.href = objectUrl;
    a.download = `companies-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
    toast.success(`Đã xuất ${companies.length} công ty`);
  } catch (e) {
    toast.error(e instanceof Error ? `Lỗi: ${e.message}` : 'Xuất danh sách công ty thất bại');
  } finally {
    exporting.value = false;
  }
}

onMounted(() => {
  if (store.companies.length === 0) store.refetch();
  store.fetchAdminSummary();
});

/* ============================================================================
 * Search debounce
 * ==========================================================================*/
const DEBOUNCE_MS = 400;
const searchInput = ref<string>(filters.value.search);
let searchTimeout: ReturnType<typeof setTimeout> | null = null;

watch(searchInput, (val) => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    searchTimeout = null;
    store.setFilter('search', val);
  }, DEBOUNCE_MS);
});
watch(() => filters.value.search, (val) => {
  if (searchInput.value !== val) searchInput.value = val;
});

/* ============================================================================
 * Status filter pills
 * ==========================================================================*/
const statusTabs = [
  { value: 'all',     label: 'Tất cả' },
  { value: 'active',  label: 'Hoạt động' },
  { value: 'banned',  label: 'Bị cấm' },
  { value: 'removed', label: 'Đã xóa' },
] as const;

const statusTabCount = (status: CompanyStatus | 'all'): number | null => {
  if (!adminSummary.value) return null;
  return status === 'all' ? adminSummary.value.total : adminSummary.value.byStatus[status];
};

const statusDotColor = (status: string): string => {
  switch (status) {
    case 'all':     return 'bg-slate-400';
    case 'active':  return 'bg-emerald-500';
    case 'banned':  return 'bg-red-500';
    case 'removed': return 'bg-gray-400';
    default:        return 'bg-slate-400';
  }
};

/* ============================================================================
 * Dropdown filters
 * ==========================================================================*/
const industryOptions = computed(() => [
  { value: '', label: 'Tất cả lĩnh vực' },
  ...(adminSummary.value?.industries ?? []).map((value) => ({ value, label: value })),
]);

const sizeOptions = computed(() => [
  { value: '', label: 'Tất cả quy mô' },
  ...(adminSummary.value?.sizeRanges ?? []).map((value) => ({ value, label: value })),
]);

type DropdownName = 'industry' | 'size';
const openDropdown = ref<DropdownName | null>(null);
const toggleDropdown = (name: DropdownName) => {
  openDropdown.value = openDropdown.value === name ? null : name;
};
const closeDropdowns = () => { openDropdown.value = null; };

const currentIndustryLabel = computed(() =>
  industryOptions.value.find(o => o.value === filters.value.industry)?.label ?? 'Lĩnh vực',
);
const currentSizeLabel = computed(() =>
  sizeOptions.value.find(o => o.value === filters.value.sizeRange)?.label ?? 'Quy mô',
);

const hasActiveFilter = computed(() =>
  filters.value.search !== '' || filters.value.status !== 'all'
  || filters.value.industry !== '' || filters.value.sizeRange !== '',
);

async function refreshData(): Promise<void> {
  await Promise.all([store.refetch(), store.fetchAdminSummary()]);
}

/* ============================================================================
 * Card visual helpers
 * ==========================================================================*/
/** Hash company name → gradient (8 tone). */
function companyGradient(name: string): string {
  const palette: [string, string][] = [
    ['#192a56', '#2563eb'],
    ['#3b82f6', '#2563eb'], // blue
    ['#1e3a8a', '#3b82f6'],
    ['#1d4ed8', '#60a5fa'],
    ['#334155', '#2563eb'],
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const [c1, c2] = palette[Math.abs(hash) % palette.length];
  return `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`;
}

/** Initials từ tên công ty (1-2 ký tự). */
function companyInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

/* ============================================================================
 * Action menu + status change confirm
 * ==========================================================================*/
type PendingAction = { company: Company; targetStatus: CompanyStatus } | null;
const pendingAction = ref<PendingAction>(null);
const viewingCompany = ref<Company | null>(null);

function askStatusChange(c: Company, targetStatus: CompanyStatus): void {
  pendingAction.value = { company: c, targetStatus };
}

const STATUS_META: Record<CompanyStatus, { title: string; verb: string; msg: string }> = {
  active:  { title: 'Kích hoạt công ty',  verb: 'Kích hoạt', msg: 'Công ty sẽ hoạt động trở lại trên hệ thống.' },
  banned:  { title: 'Cấm công ty',        verb: 'Cấm',       msg: 'Công ty và toàn bộ job của họ sẽ bị ẩn khỏi kết quả tìm kiếm.' },
  removed: { title: 'Xóa công ty',        verb: 'Xóa',       msg: 'Công ty sẽ bị đánh dấu "removed". Hành động này khó hoàn tác.' },
};

const confirmTitle    = computed(() => pendingAction.value ? STATUS_META[pendingAction.value.targetStatus].title : '');
const confirmMessage  = computed(() => {
  const a = pendingAction.value;
  return a ? `${STATUS_META[a.targetStatus].msg} — Công ty: ${a.company.name}` : '';
});
const confirmBtnText  = computed(() => pendingAction.value ? STATUS_META[pendingAction.value.targetStatus].verb : 'Xác nhận');
const confirmVariant  = computed<'default' | 'danger'>(() => {
  const a = pendingAction.value;
  return a && (a.targetStatus === 'banned' || a.targetStatus === 'removed') ? 'danger' : 'default';
});

async function performConfirm(): Promise<void> {
  const a = pendingAction.value;
  if (!a) return;
  await store.changeStatus(a.company.id, a.targetStatus);
  pendingAction.value = null;
}
const closeConfirm = () => { pendingAction.value = null; };

type ActionItem = { label?: string; onClick?: () => void; tone?: 'default' | 'danger'; disabled?: boolean; separator?: boolean };

function buildActions(c: Company): ActionItem[] {
  const items: ActionItem[] = [];
  if (c.website) {
    items.push({ label: 'Mở website', onClick: () => window.open(c.website!, '_blank') });
    items.push({ separator: true });
  }
  const statusItems: { status: CompanyStatus; label: string }[] = [
    { status: 'active',  label: 'Kích hoạt' },
    { status: 'banned',  label: 'Cấm công ty' },
    { status: 'removed', label: 'Xóa công ty' },
  ];
  for (const s of statusItems) {
    const isCurrent = c.status === s.status;
    items.push({
      label: isCurrent ? `${s.label} (hiện tại)` : s.label,
      onClick: () => askStatusChange(c, s.status),
      disabled: isCurrent,
      tone: (s.status === 'banned' || s.status === 'removed') ? 'danger' : 'default',
    });
  }
  return items;
}

const isEmpty = computed(() => !loading.value && paged.value.length === 0);
</script>

<template>
  <div class="min-h-screen bg-[#f4f6fb] font-sans text-[#1e293b]">
    <!-- Overlay đóng dropdown khi click ngoài -->
    <div v-if="openDropdown" class="fixed inset-0 z-10" @click="closeDropdowns" />

    <header class="relative z-20 flex items-center justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4 shadow-[0_1px_6px_rgba(0,0,0,0.04)] sm:px-6">
      <div class="min-w-0">
        <h1 class="text-xl font-black leading-tight tracking-tight text-[#192a56]">QUẢN LÝ CÔNG TY</h1>
        <p class="mt-0.5 text-xs font-medium text-slate-500">
          Theo dõi hồ sơ, hoạt động tuyển dụng và trạng thái công ty
        </p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <button
          type="button"
          :disabled="exporting"
          class="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#192a56] px-3 text-xs font-bold text-white transition hover:bg-blue-800 disabled:opacity-50"
          @click="exportCSV"
        >
          <Loader2 v-if="exporting" class="h-3.5 w-3.5 animate-spin" />
          <Download v-else class="h-3.5 w-3.5" />
          <span class="hidden sm:inline">{{ exporting ? 'Đang xuất...' : 'Xuất CSV' }}</span>
        </button>
        <button
          type="button"
          title="Làm mới danh sách"
          aria-label="Làm mới danh sách"
          :disabled="loading"
          class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-blue-600 disabled:opacity-50"
          @click="refreshData"
        >
          <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': loading }" />
        </button>
      </div>
    </header>

    <main class="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-5 lg:p-6">
      <section class="space-y-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] sm:p-5">
        <div>
          <h2 class="text-base font-black tracking-tight text-slate-900">Tất cả công ty</h2>
          <p class="mt-0.5 text-xs font-medium text-slate-500">Tìm kiếm, lọc và quản lý trạng thái công ty</p>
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
            {{ t.label }}
            <span
              v-if="statusTabCount(t.value) !== null"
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
              placeholder="Tìm kiếm theo tên công ty..."
              class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 transition focus:border-blue-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <!-- Industry dropdown -->
          <div class="relative">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition"
              :class="filters.industry !== ''
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'"
              @click="toggleDropdown('industry')"
            >
              {{ currentIndustryLabel }}
              <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
            </button>
            <div
              v-if="openDropdown === 'industry'"
              class="absolute left-0 z-20 mt-1 w-56 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in industryOptions"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                :class="filters.industry === o.value ? 'font-bold text-blue-700' : ''"
                @click="store.setFilter('industry', o.value); closeDropdowns()"
              >
                {{ o.label }}
              </button>
            </div>
          </div>

          <!-- Size dropdown -->
          <div class="relative">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition"
              :class="filters.sizeRange !== ''
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'"
              @click="toggleDropdown('size')"
            >
              {{ currentSizeLabel }}
              <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
            </button>
            <div
              v-if="openDropdown === 'size'"
              class="absolute left-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in sizeOptions"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                :class="filters.sizeRange === o.value ? 'font-bold text-blue-700' : ''"
                @click="store.setFilter('sizeRange', o.value); closeDropdowns()"
              >
                {{ o.label }}
              </button>
            </div>
          </div>
        </div>

        <!-- Clear filters -->
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-blue-700 transition-all duration-150 hover:bg-blue-50"
          :class="hasActiveFilter
            ? 'opacity-100 pointer-events-auto'
            : 'pointer-events-none opacity-0 select-none'"
          :aria-hidden="!hasActiveFilter"
          @click="store.resetFilters(); searchInput = ''"
        >
          <X class="h-3 w-3" />
          Xoá bộ lọc
        </button>
      </div>
      </section>

      <!-- ===== COMPANY CARDS GRID ===== -->
      <!-- Loading skeleton -->
      <div v-if="loading && paged.length === 0" class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div
          v-for="i in 6"
          :key="i"
          class="animate-pulse rounded-2xl border border-gray-100 bg-white p-5"
        >
          <div class="flex items-start gap-4">
            <div class="h-14 w-14 shrink-0 rounded-2xl bg-gray-100" />
            <div class="flex-1 space-y-2">
              <div class="h-4 w-40 rounded bg-gray-100" />
              <div class="h-3 w-24 rounded bg-gray-100" />
              <div class="h-3 w-32 rounded bg-gray-100" />
            </div>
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
        >
          Thử lại
        </button>
      </div>

      <!-- Empty -->
      <div
        v-else-if="isEmpty"
        class="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-20 text-center shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
      >
        <div class="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50">
          <Inbox class="h-7 w-7 text-blue-600" />
        </div>
        <p class="text-base font-bold text-slate-900">Không tìm thấy công ty</p>
        <p class="text-sm text-slate-500">Thử thay đổi bộ lọc hoặc từ khoá tìm kiếm.</p>
        <button
          v-if="hasActiveFilter"
          type="button"
          class="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700 transition hover:bg-blue-100"
          @click="store.resetFilters(); searchInput = ''"
        >
          <X class="h-3.5 w-3.5" />
          Xoá bộ lọc
        </button>
      </div>

      <!-- Company cards -->
      <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <article
          v-for="c in paged"
          :key="c.id"
          class="group relative flex flex-col rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
        >
          <!-- Header: avatar + tên + action menu -->
          <div class="flex items-start gap-4">
            <!-- Logo / Avatar gradient -->
            <div
              v-if="c.logoUrl"
              class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-sm"
            >
              <img :src="c.logoUrl" :alt="c.name" class="h-full w-full object-contain" />
            </div>
            <div
              v-else
              class="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-white shadow-sm"
              :style="{ background: companyGradient(c.name) }"
            >
              {{ companyInitials(c.name) }}
            </div>

            <!-- Info -->
            <div class="min-w-0 flex-1">
              <p class="truncate text-base font-bold leading-tight text-slate-900">
                {{ c.name }}
              </p>
              <p v-if="c.industry" class="mt-0.5 truncate text-xs text-slate-500">
                {{ c.industry }}
              </p>
              <a
                v-if="c.email"
                :href="`mailto:${c.email}`"
                class="mt-1 flex min-w-0 items-center gap-1 truncate text-xs text-slate-500 hover:text-blue-700"
                :title="c.email"
              >
                <Mail class="h-3 w-3 shrink-0" />
                <span class="truncate">{{ c.email }}</span>
              </a>
              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                <CompanyStatusBadge :status="c.status" />
                <span
                  v-if="c.sizeRange"
                  class="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500 ring-1 ring-inset ring-slate-200"
                >
                  <Users class="h-3 w-3" />
                  {{ c.sizeRange }}
                </span>
              </div>
            </div>

            <!-- Action menu -->
            <div class="shrink-0">
              <AdminActionMenu :actions="buildActions(c)" />
            </div>
          </div>

          <!-- Footer: meta info + Xem chi tiết -->
          <div class="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
            <div class="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
              <span v-if="c.jobCount !== undefined" class="flex items-center gap-1">
                <Briefcase class="h-3 w-3 shrink-0" />
                {{ c.liveJobCount ?? 0 }} đang tuyển / {{ c.jobCount }} tin
              </span>
              <span v-if="c.website" class="flex items-center gap-1 truncate hover:text-blue-700">
                <Globe class="h-3 w-3 shrink-0" />
                <a :href="c.website" target="_blank" rel="noopener noreferrer" class="truncate hover:underline">
                  {{ c.website.replace(/^https?:\/\//, '') }}
                </a>
              </span>
              <span class="flex items-center gap-1">
                <Calendar class="h-3 w-3 shrink-0 text-slate-400" />
                Tham gia: {{ formatDate(c.createdAt) }}
              </span>
            </div>
            <!-- Xem chi tiết button -->
            <button
              type="button"
              class="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-blue-700 transition hover:text-blue-800"
              @click="viewingCompany = c"
            >
              Xem chi tiết
              <ChevronRight class="h-3.5 w-3.5" />
            </button>
          </div>
        </article>
      </div>

      <!-- ===== 5. PAGINATION ===== -->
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
      :confirm-text="confirmBtnText"
      cancel-text="Huỷ"
      @update:open="(v) => { if (!v) closeConfirm() }"
      @confirm="performConfirm"
    />
    <CompanyViewModal
      :open="viewingCompany !== null"
      :company="viewingCompany"
      @update:open="(val) => { if (!val) viewingCompany = null; }"
    />
  </div>
</template>








