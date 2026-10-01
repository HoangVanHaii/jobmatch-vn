<script setup lang="ts">
/**
 * CompaniesView — trang quản lý Công ty cho Admin (/admin/companies).
 *
 * Layout (card grid 2 cột — giống AllJobsView):
 *   1. Hero header: gradient teal + title + 2 stats (Tổng / Đang hoạt động) + Refresh
 *   2. Status filter pills: 4 pills (Tất cả + 3 status)
 *   3. Toolbar: search + 2 filters (Lĩnh vực / Quy mô) + Xoá bộ lọc
 *   4. Company cards grid: 2 cột desktop, 1 mobile.
 *      Mỗi card có logo/avatar (gradient từ tên), tên, industry, website,
 *      sizeRange, status badge, action menu
 *   5. Pagination
 *
 * Color theme: teal (phân biệt với Users=indigo, Jobs=emerald).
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
  Users, Briefcase, Sparkles, Calendar, Download, Loader2
} from 'lucide-vue-next';
import { formatDate } from '@/utils/format';
import type { Company, CompanyStatus } from '@/types/company';

const store = useAdminCompaniesStore();
const toast = useToastStore();
const { paged, loading, error, page, pageSize, total, filters } = storeToRefs(store);

const exporting = ref(false);
async function exportCSV() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const res = await adminCompanyApi.list({
      page: 1, limit: 10000, search: filters.value.search || undefined,
      industry: filters.value.industry !== 'all' ? filters.value.industry : undefined,
      sizeRange: filters.value.sizeRange !== 'all' ? filters.value.sizeRange : undefined,
      status: filters.value.status !== 'all' ? filters.value.status : undefined,
    });
    if (!res.data.length) return toast.info('Không có dữ liệu');
    const bom = '\uFEFF';
    const escape = (s: any) => `"` + String(s || '').replace(/"/g, '""') + `"`;
    const headers = ['Tên công ty', 'Lĩnh vực', 'Quy mô', 'Trạng thái', 'Website', 'Địa chỉ', 'Ngày tạo'];
    const rows = res.data.map((c: any) => [
      c.name, c.industry, c.sizeRange, c.status, c.website, 
      c.address ? [c.address.detail, c.address.district, c.address.city].filter(Boolean).join(', ') : '', 
      formatDate(c.createdAt)
    ]);
    const csv = [headers, ...rows].map(r => r.map(escape).join(',')).join('\r\n');
    const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `companies-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    toast.success(`Đã xuất ${res.data.length} công ty`);
  } catch (e: any) {
    toast.error('Lỗi: ' + e.message);
  } finally { exporting.value = false; }
}

onMounted(() => {
  if (store.companies.length === 0) store.refetch();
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
const INDUSTRY_OPTIONS = [
  { value: '', label: 'Tất cả lĩnh vực' },
  { value: 'Công nghệ thông tin', label: 'Công nghệ thông tin' },
  { value: 'Tài chính - Ngân hàng', label: 'Tài chính - Ngân hàng' },
  { value: 'Bán lẻ - Thương mại', label: 'Bán lẻ - Thương mại' },
  { value: 'Sản xuất', label: 'Sản xuất' },
  { value: 'Y tế - Dược phẩm', label: 'Y tế - Dược phẩm' },
  { value: 'Giáo dục', label: 'Giáo dục' },
  { value: 'Truyền thông - Marketing', label: 'Truyền thông - Marketing' },
  { value: 'Xây dựng - Bất động sản', label: 'Xây dựng - Bất động sản' },
  { value: 'Logistics - Vận chuyển', label: 'Logistics - Vận chuyển' },
];

const SIZE_OPTIONS = [
  { value: '', label: 'Tất cả quy mô' },
  { value: '1-10', label: '1 - 10 người' },
  { value: '11-50', label: '11 - 50 người' },
  { value: '51-200', label: '51 - 200 người' },
  { value: '201-500', label: '201 - 500 người' },
  { value: '501-1000', label: '501 - 1.000 người' },
  { value: '1001+', label: '1.000+ người' },
];

type DropdownName = 'industry' | 'size';
const openDropdown = ref<DropdownName | null>(null);
const toggleDropdown = (name: DropdownName) => {
  openDropdown.value = openDropdown.value === name ? null : name;
};
const closeDropdowns = () => { openDropdown.value = null; };

const currentIndustryLabel = computed(() =>
  INDUSTRY_OPTIONS.find(o => o.value === filters.value.industry)?.label ?? 'Lĩnh vực',
);
const currentSizeLabel = computed(() =>
  SIZE_OPTIONS.find(o => o.value === filters.value.sizeRange)?.label ?? 'Quy mô',
);

const hasActiveFilter = computed(() =>
  filters.value.search !== '' || filters.value.status !== 'all'
  || filters.value.industry !== '' || filters.value.sizeRange !== '',
);

/* ============================================================================
 * Hero summary
 * ==========================================================================*/
const summaryActive = computed(() =>
  paged.value.filter((c: Company) => c.status === 'active').length,
);

/* ============================================================================
 * Card visual helpers
 * ==========================================================================*/
/** Hash company name → gradient (8 tone). */
function companyGradient(name: string): string {
  const palette: [string, string][] = [
    ['#14b8a6', '#0d9488'], // teal
    ['#3b82f6', '#2563eb'], // blue
    ['#8b5cf6', '#7c3aed'], // violet
    ['#f59e0b', '#d97706'], // amber
    ['#06b6d4', '#0891b2'], // cyan
    ['#10b981', '#059669'], // emerald
    ['#ec4899', '#db2777'], // pink
    ['#6366f1', '#4f46e5'], // indigo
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
  <div class="min-h-screen bg-gray-50 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
    <!-- Overlay đóng dropdown khi click ngoài -->
    <div v-if="openDropdown" class="fixed inset-0 z-10" @click="closeDropdowns" />

    <div class="mx-auto max-w-7xl space-y-6">
      <!-- ===== 1. HERO HEADER ===== -->
      <div
        class="relative overflow-hidden rounded-2xl border border-gray-100 p-6 sm:p-8"
        style="background: linear-gradient(135deg, #f0fdfa 0%, #ffffff 60%);"
      >
        <!-- Decorative blob -->
        <div
          class="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full opacity-30"
          style="background: radial-gradient(circle, #14b8a6 0%, transparent 70%);"
        />

        <div class="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <!-- Title -->
          <div class="flex items-start gap-4">
            <div
              class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl shadow-lg shadow-teal-500/25"
              style="background: linear-gradient(135deg, #14b8a6 0%, #0d9488 100%);"
            >
              <Building2 class="h-7 w-7 text-white" />
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h1 class="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
                  Công ty
                </h1>
                <span class="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-semibold text-teal-700">
                  <Sparkles class="h-3 w-3" />
                  Company Directory
                </span>
              </div>
              <p class="mt-1 text-sm text-gray-500">
                Quản lý toàn bộ công ty trên hệ thống — xem, lọc và thay đổi trạng thái.
              </p>
            </div>
          </div>

          <!-- Stats + Refresh -->
          <div class="flex flex-wrap items-center gap-3 sm:gap-6">
            <div class="flex items-baseline gap-1.5">
              <span class="text-2xl font-bold tabular-nums text-gray-900">{{ total }}</span>
              <span class="text-xs font-medium text-gray-500">Tổng</span>
            </div>
            <div class="hidden h-8 w-px bg-gray-200 sm:block" />
            <div class="flex items-baseline gap-1.5">
              <span class="text-2xl font-bold tabular-nums text-teal-600">{{ summaryActive }}</span>
              <span class="text-xs font-medium text-gray-500">Hoạt động</span>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-md border border-teal-600 bg-teal-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-teal-700 disabled:opacity-50"
              :disabled="exporting"
              @click="exportCSV"
            >
              <Loader2 v-if="exporting" class="h-3.5 w-3.5 animate-spin" />
              <Download v-else class="h-3.5 w-3.5" />
              {{ exporting ? 'Đang xuất...' : 'Xuất CSV' }}
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
              :disabled="loading"
              @click="store.refetch()"
            >
              <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" />
              Làm mới
            </button>
          </div>
        </div>
      </div>

      <!-- ===== 2. STATUS FILTER PILLS ===== -->
      <div class="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <div class="flex items-center gap-2 pb-1 min-w-max sm:flex-wrap sm:min-w-0 sm:pb-0">
          <button
            v-for="t in statusTabs"
            :key="t.value"
            type="button"
            class="group inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm font-medium transition"
            :class="filters.status === t.value
              ? 'border-teal-500 bg-teal-500 text-white shadow-sm shadow-teal-500/30'
              : 'border-gray-200 bg-white text-gray-600 hover:border-teal-300 hover:text-teal-700 hover:bg-teal-50/50'"
            @click="store.setFilter('status', t.value)"
          >
            <span
              class="h-1.5 w-1.5 rounded-full"
              :class="filters.status === t.value ? 'bg-white' : statusDotColor(t.value)"
            />
            {{ t.label }}
          </button>
        </div>
      </div>

      <!-- ===== 3. TOOLBAR ===== -->
      <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div class="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <!-- Search -->
          <div class="relative sm:max-w-xs sm:flex-1">
            <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              v-model="searchInput"
              type="search"
              placeholder="Tìm kiếm theo tên công ty..."
              class="w-full rounded-full border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm text-gray-900 transition focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            />
          </div>

          <!-- Industry dropdown -->
          <div class="relative">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm text-gray-700 transition"
              :class="filters.industry !== ''
                ? 'border-teal-500 bg-teal-50 text-teal-700'
                : 'border-gray-200 bg-white hover:border-teal-300'"
              @click="toggleDropdown('industry')"
            >
              {{ currentIndustryLabel }}
              <ChevronDown class="h-3.5 w-3.5 text-gray-400" />
            </button>
            <div
              v-if="openDropdown === 'industry'"
              class="absolute left-0 z-20 mt-1 w-56 rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in INDUSTRY_OPTIONS"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm transition hover:bg-teal-50"
                :class="filters.industry === o.value ? 'font-medium text-teal-700' : 'text-gray-700'"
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
              class="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm text-gray-700 transition"
              :class="filters.sizeRange !== ''
                ? 'border-teal-500 bg-teal-50 text-teal-700'
                : 'border-gray-200 bg-white hover:border-teal-300'"
              @click="toggleDropdown('size')"
            >
              {{ currentSizeLabel }}
              <ChevronDown class="h-3.5 w-3.5 text-gray-400" />
            </button>
            <div
              v-if="openDropdown === 'size'"
              class="absolute left-0 z-20 mt-1 w-44 rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in SIZE_OPTIONS"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm transition hover:bg-teal-50"
                :class="filters.sizeRange === o.value ? 'font-medium text-teal-700' : 'text-gray-700'"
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
          class="inline-flex items-center gap-1 rounded-full px-3 py-2 text-xs font-medium text-teal-700 transition-all duration-150 hover:bg-teal-50"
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

      <!-- ===== 4. COMPANY CARDS GRID ===== -->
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
        class="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-gray-200 bg-white px-6 py-20 text-center"
      >
        <div class="flex h-14 w-14 items-center justify-center rounded-full bg-teal-50">
          <Inbox class="h-7 w-7 text-teal-500" />
        </div>
        <p class="text-base font-semibold text-gray-900">Không tìm thấy công ty</p>
        <p class="text-sm text-gray-500">Thử thay đổi bộ lọc hoặc từ khoá tìm kiếm.</p>
        <button
          v-if="hasActiveFilter"
          type="button"
          class="mt-2 inline-flex items-center gap-1.5 rounded-full border border-teal-300 bg-teal-50 px-3 py-1.5 text-sm font-medium text-teal-700 transition hover:bg-teal-100"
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
          class="group relative flex flex-col rounded-2xl border border-gray-100 bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-teal-200 hover:shadow-lg hover:shadow-teal-500/5"
        >
          <!-- Header: avatar + tên + action menu -->
          <div class="flex items-start gap-4">
            <!-- Logo / Avatar gradient -->
            <div
              v-if="c.logoUrl"
              class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl shadow-sm"
            >
              <img :src="c.logoUrl" :alt="c.name" class="h-full w-full object-contain" />
            </div>
            <div
              v-else
              class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-sm"
              :style="{ background: companyGradient(c.name) }"
            >
              {{ companyInitials(c.name) }}
            </div>

            <!-- Info -->
            <div class="min-w-0 flex-1">
              <p class="truncate text-base font-bold text-gray-900 leading-tight">
                {{ c.name }}
              </p>
              <p v-if="c.industry" class="mt-0.5 truncate text-xs text-gray-500">
                {{ c.industry }}
              </p>
              <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
                <CompanyStatusBadge :status="c.status" />
                <span
                  v-if="c.sizeRange"
                  class="inline-flex items-center gap-1 rounded-full bg-gray-50 px-2 py-0.5 text-[11px] text-gray-500 ring-1 ring-gray-200/70"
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
          <div class="mt-4 flex items-center justify-between border-t border-gray-50 pt-3">
            <div class="flex flex-wrap items-center gap-3 text-[11px] text-gray-400">
              <span v-if="c.website" class="flex items-center gap-1 truncate hover:text-teal-600">
                <Globe class="h-3 w-3 shrink-0" />
                <a :href="c.website" target="_blank" class="truncate hover:underline">
                  {{ c.website.replace(/^https?:\/\//, '') }}
                </a>
              </span>
              <span class="flex items-center gap-1">
                <Calendar class="h-3 w-3 shrink-0" />
                Tham gia: {{ formatDate(c.createdAt) }}
              </span>
            </div>
            <!-- Xem chi tiết button -->
            <button
              type="button"
              class="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-teal-600 transition hover:text-teal-800"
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
        class="rounded-2xl border border-gray-100 bg-white px-2 py-1"
      >
        <AdminPagination
          :page="page"
          :page-size="pageSize"
          :total="total"
          @update:page="store.goToPage($event)"
        />
      </div>
    </div>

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








