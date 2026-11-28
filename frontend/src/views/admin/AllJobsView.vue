<script setup lang="ts">
/**
 * AllJobsView — trang quản lý Job cho Admin (/admin/jobs).
 *
 * Dashboard-style header, filter panel and job cards.
 */
import { onMounted, ref, computed, watch, type Component } from 'vue';
import { storeToRefs } from 'pinia';
import { useAdminJobsStore, type JobStatusFilter } from '@stores/adminJobs';
import { useToastStore } from '@stores/toast';
import { adminJobApi } from '@/services/adminJob.api';
import JobStatusBadge from '@components/admin/JobStatusBadge.vue';
import AdminPagination from '@components/admin/AdminPagination.vue';
import AdminActionMenu from '@components/admin/AdminActionMenu.vue';
import AdminModal from '@components/admin/AdminModal.vue';
import ConfirmModal from '@components/common/ConfirmModal.vue';
import {
  Search, Inbox, RefreshCw, ChevronDown, X, Briefcase, MapPin,
  DollarSign, Users, Loader2, Eye, Award, Building2,
  TrendingUp, ChevronRight, FileText, Clock, Calendar, Star, UserRound,
  AlertTriangle, Play, XCircle, XSquare,
} from 'lucide-vue-next';
import { formatDate, relativeTime } from '@/utils/format';
import type { JobDetail, JobStatus, JobLevel, JobType, WorkType, HiringStatus } from '@/types/job';

/** Shape action item — mirror với AdminActionMenu.vue (component này không export type). */
type ActionItem = {
  label?: string;
  onClick?: () => void;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  separator?: boolean;
  icon?: Component;
  active?: boolean;
  header?: boolean;
};

const store = useAdminJobsStore();
const toast = useToastStore();
const { jobs, loading, error, page, pageSize, total, counts, filters, paged, canGoNext, canGoPrev } = storeToRefs(store);

onMounted(() => {
  store.refetch();
  store.fetchCounts();
});

/* ============================================================================
 * Search debounce
 * ==========================================================================*/
const SEARCH_DEBOUNCE_MS = 400;
const searchInput = ref<string>(filters.value.q);
let searchTimeout: ReturnType<typeof setTimeout> | null = null;
watch(searchInput, (q) => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    searchTimeout = null;
    store.setFilter('q', q);
  }, SEARCH_DEBOUNCE_MS);
});
watch(() => filters.value.q, (q) => { if (searchInput.value !== q) searchInput.value = q; });

/* ============================================================================
 * Filter options
 * ==========================================================================*/
const STATUS_OPTIONS: { value: JobStatusFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'draft', label: 'Bản nháp' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'ai_scanning', label: 'AI đang quét' },
  { value: 'ai_flagged', label: 'AI cảnh báo' },
  { value: 'live', label: 'Đang tuyển' },
  { value: 'expired', label: 'Hết hạn' },
  { value: 'closed', label: 'Đã đóng' },
];

const LEVEL_OPTIONS: { value: '' | JobLevel; label: string }[] = [
  { value: '', label: 'Tất cả cấp bậc' },
  { value: 'intern', label: 'Intern' },
  { value: 'fresher', label: 'Fresher' },
  { value: 'junior', label: 'Junior' },
  { value: 'mid', label: 'Mid' },
  { value: 'senior', label: 'Senior' },
  { value: 'lead', label: 'Lead' },
  { value: 'manager', label: 'Manager' },
];

const TYPE_OPTIONS: { value: '' | JobType; label: string }[] = [
  { value: '', label: 'Tất cả loại hình' },
  { value: 'full-time', label: 'Toàn thời gian' },
  { value: 'part-time', label: 'Bán thời gian' },
  { value: 'contract', label: 'Hợp đồng' },
  { value: 'internship', label: 'Thực tập' },
  { value: 'freelance', label: 'Freelance' },
];

const SORT_OPTIONS: { value: 'newest' | 'oldest' | 'views' | 'applies'; label: string }[] = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'oldest', label: 'Cũ nhất' },
  { value: 'views', label: 'Lượt xem' },
  { value: 'applies', label: 'Lượt nộp' },
];

const openDropdown = ref<'status' | 'level' | 'type' | 'sort' | null>(null);
function toggleDropdown(name: 'status' | 'level' | 'type' | 'sort'): void {
  openDropdown.value = openDropdown.value === name ? null : name;
}
function closeDropdowns(): void { openDropdown.value = null; }
function selectStatus(v: string): void { store.setFilter('status', v as JobStatusFilter); closeDropdowns(); }
function selectLevel(v: string): void { store.setFilter('jobLevel', v as '' | JobLevel); closeDropdowns(); }
function selectType(v: string): void { store.setFilter('jobType', v as '' | JobType); closeDropdowns(); }
function selectSort(v: string): void { store.setFilter('sort', v as 'newest' | 'oldest' | 'views' | 'applies'); closeDropdowns(); }
function currentLabel(name: 'status' | 'level' | 'type' | 'sort'): string {
  if (name === 'status') return STATUS_OPTIONS.find(o => o.value === filters.value.status)?.label ?? '';
  if (name === 'level') return LEVEL_OPTIONS.find(o => o.value === filters.value.jobLevel)?.label ?? '';
  if (name === 'type') return TYPE_OPTIONS.find(o => o.value === filters.value.jobType)?.label ?? '';
  return SORT_OPTIONS.find(o => o.value === filters.value.sort)?.label ?? '';
}
function hasActiveFilter(): boolean {
  return filters.value.q !== '' || filters.value.status !== 'all' || filters.value.jobLevel !== '' || filters.value.jobType !== '' || filters.value.sort !== 'newest';
}

/* ============================================================================
 * Format helpers
 * ==========================================================================*/
const JOB_TYPE_LABEL: Record<JobType, string> = {
  'full-time': 'Full-time',
  'part-time': 'Part-time',
  contract: 'Hợp đồng',
  internship: 'Thực tập',
  freelance: 'Freelance',
};
const JOB_LEVEL_LABEL: Record<JobLevel, string> = {
  intern: 'Intern', fresher: 'Fresher', junior: 'Junior', mid: 'Mid',
  senior: 'Senior', lead: 'Lead', manager: 'Manager',
};
function formatSalary(min: string | null, max: string | null, currency: string | null): string {
  if (!min && !max) return 'Thỏa thuận';
  const fmt = (v: string) => {
    const n = Number(v);
    if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)} tỷ`;
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(0)} tr`;
    return n.toLocaleString('vi-VN');
  };
  const cur = currency || 'VND';
  if (min && max) return `${fmt(min)} - ${fmt(max)} ${cur}`;
  if (min) return `Từ ${fmt(min)} ${cur}`;
  return `Đến ${fmt(max!)} ${cur}`;
}
function formatLocation(loc: { city?: string; district?: string } | null, workType?: WorkType | null): string {
  const parts: string[] = [];
  if (loc?.city) parts.push(loc.city);
  if (workType === 'remote') parts.push('Remote');
  else if (workType === 'hybrid') parts.push('Hybrid');
  return parts.join(' · ') || '—';
}

/* ============================================================================
 * Card visual helpers — tạo cảm giác "rich content" cho card
 * ==========================================================================*/

/** Lấy 1-2 chữ cái đầu của tên công ty làm avatar fallback. */
function companyInitial(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }
  return name.charAt(0).toUpperCase();
}

/** Keep company avatars within the dashboard's navy and blue palette. */
function companyGradient(name: string | null | undefined): string {
  if (!name) return 'linear-gradient(135deg, #192a56 0%, #2563eb 100%)';
  const palette: [string, string][] = [
    ['#192a56', '#2563eb'],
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

function hiringStatusLabel(status: HiringStatus): string {
  if (status === 'urgent') return 'Tuyển gấp';
  if (status === 'active') return 'Đang tích cực tuyển';
  return '';
}

function companyStatusLabel(status?: string | null): string {
  if (status === 'banned') return 'Công ty bị cấm';
  if (status === 'removed') return 'Công ty đã gỡ';
  return '';
}

function formatExperience(min?: number | null, max?: number | null): string {
  if (min == null && max == null) return '';
  if (min != null && max != null) return `${min}–${max} năm kinh nghiệm`;
  if (min != null) return `Từ ${min} năm kinh nghiệm`;
  return `Tối đa ${max} năm kinh nghiệm`;
}

/** Màu dot cho status filter pill. */
function statusDotColor(status: JobStatusFilter): string {
  switch (status) {
    case 'all':         return 'bg-slate-400';
    case 'draft':       return 'bg-slate-400';
    case 'pending':     return 'bg-amber-500';
    case 'ai_scanning': return 'bg-indigo-500';
    case 'ai_flagged':  return 'bg-red-500';
    case 'live':        return 'bg-emerald-500';
    case 'expired':     return 'bg-slate-600';
    case 'closed':      return 'bg-gray-500';
  }
}

/* ============================================================================
 * Counts từ BE, toàn cục và không phụ thuộc filter / page hiện tại.
 * ==========================================================================*/
const summary = computed(() => ({
  total: counts.value?.total ?? 0,
  totalApplicants: counts.value?.totalApplicants ?? 0,
  draft: counts.value?.byStatus.draft ?? 0,
  pending: counts.value?.byStatus.pending ?? 0,
  ai_scanning: counts.value?.byStatus.ai_scanning ?? 0,
  ai_flagged: counts.value?.byStatus.ai_flagged ?? 0,
  live: counts.value?.byStatus.live ?? 0,
  expired: counts.value?.byStatus.expired ?? 0,
  closed: counts.value?.byStatus.closed ?? 0,
}));

/* ============================================================================
 * Status tabs — click để filter
 * ==========================================================================*/
const statusTabs: { value: JobStatusFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'draft', label: 'Bản nháp' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'ai_scanning', label: 'AI đang quét' },
  { value: 'ai_flagged', label: 'AI cảnh báo' },
  { value: 'live', label: 'Đang tuyển' },
  { value: 'expired', label: 'Hết hạn' },
  { value: 'closed', label: 'Đã đóng' },
];
const tabCount = (status: JobStatusFilter): number => {
  if (status === 'all') return summary.value.total;
  return summary.value[status as keyof typeof summary.value] as number || 0;
};

/* ============================================================================
 * Status change modal — admin change bất kỳ status nào
 * Mỗi option có icon Lucide để hiển thị trong action menu + quick switcher.
 * ==========================================================================*/
const STATUS_CHANGE_OPTIONS: { value: JobStatus; label: string; icon: Component }[] = [
  { value: 'draft', label: 'Bản nháp', icon: FileText },
  { value: 'pending', label: 'Chờ duyệt', icon: Clock },
  { value: 'ai_scanning', label: 'AI đang quét', icon: Loader2 },
  { value: 'ai_flagged', label: 'AI cảnh báo', icon: AlertTriangle },
  { value: 'live', label: 'Đang tuyển', icon: Play },
  { value: 'expired', label: 'Hết hạn', icon: XCircle },
  { value: 'closed', label: 'Đã đóng', icon: XSquare },
];
const pendingStatusChange = ref<{ jobId: string; current: JobStatus; next: JobStatus } | null>(null);
/** Loading flag cho ConfirmModal khi đang gọi API changeStatus — disable nút confirm
 *  + ESC + backdrop click để user không đóng giữa chừng. */
const statusChangeLoading = ref(false);
function askStatusChange(jobId: string, current: JobStatus, next: JobStatus): void {
  if (current === next) return;
  pendingStatusChange.value = { jobId, current, next };
}
async function confirmStatusChange(): Promise<void> {
  if (!pendingStatusChange.value || statusChangeLoading.value) return;
  statusChangeLoading.value = true;
  try {
    await store.changeStatus(pendingStatusChange.value.jobId, pendingStatusChange.value.next);
    // Chỉ đóng modal khi API + refetch đã xong (store đã toast success/error).
    pendingStatusChange.value = null;
  } finally {
    statusChangeLoading.value = false;
  }
}
function cancelStatusChange(): void {
  if (statusChangeLoading.value) return; // Không cho đóng khi đang loading
  pendingStatusChange.value = null;
}

/** Message cho confirm modal — bind qua computed để tránh narrowing null trong template. */
const statusChangeMessage = computed<string>(() => {
  const p = pendingStatusChange.value;
  if (!p) return '';
  const cur = STATUS_CHANGE_OPTIONS.find(o => o.value === p.current)?.label ?? p.current;
  const nxt = STATUS_CHANGE_OPTIONS.find(o => o.value === p.next)?.label ?? p.next;
  return `Chuyển trạng thái từ '${cur}' sang '${nxt}'?`;
});

/* ============================================================================
 * View detail modal
 * ==========================================================================*/
const viewJobId = ref<string | null>(null);
const viewJob = ref<JobDetail | null>(null);
const viewLoading = ref(false);
function openViewDetail(jobId: string): void {
  viewJobId.value = jobId;
  viewLoading.value = true;
  // Reset state khi mở
  viewJob.value = null;
  // Gọi API lấy detail — BE trả `{ success, data: JobDetail }` → unwrap 2 lần.
  // Check viewJobId trước khi set để tránh race: nếu user đóng modal A rồi mở
  // modal B trong khi fetch A chưa xong, .then() của A không ghi đè lên B.
  adminJobApi.detail(jobId)
    .then((res) => {
      if (viewJobId.value !== jobId) return;
      viewJob.value = res.data?.data ?? null;
    })
    .catch(() => {
      if (viewJobId.value !== jobId) return;
      toast.error('Không tải được chi tiết job');
    })
    .finally(() => {
      if (viewJobId.value === jobId) viewLoading.value = false;
    });
}
function closeViewDetail(): void { viewJobId.value = null; }

/* ============================================================================
 * Action menu items
 * ==========================================================================*/
function buildActions(j: typeof jobs.value[number]): ActionItem[] {
  const items: ActionItem[] = [];
  const current = STATUS_CHANGE_OPTIONS.find(o => o.value === j.status);

  // "Xem chi tiết" đã có button riêng ở card footer → không cần duplicate trong menu.

  // Section header: "Đổi trạng thái"
  items.push({ header: true, label: 'Đổi trạng thái' });

  // Trạng thái hiện tại — show với ✓ và disabled (không click)
  if (current) {
    items.push({
      label: current.label,
      icon: current.icon,
      active: true,
      disabled: true,
    });
  }

  // Các status khác — click để đổi
  for (const opt of STATUS_CHANGE_OPTIONS) {
    if (opt.value === j.status) continue;
    items.push({
      label: opt.label,
      icon: opt.icon,
      onClick: () => askStatusChange(j.id, j.status as JobStatus, opt.value),
      tone: opt.value === 'closed' || opt.value === 'ai_flagged' ? 'danger' : 'default',
    });
  }
  return items;
}

/**
 * Top 3 status changes thường dùng để hiển thị quick switcher trên card.
 * Skip status hiện tại. Tối đa 3 option để card gọn.
 */
const QUICK_STATUS_PRIORITY: JobStatus[] = ['live', 'closed', 'draft', 'pending', 'ai_flagged', 'expired', 'ai_scanning'];
function quickStatusOptions(current: JobStatus) {
  return QUICK_STATUS_PRIORITY
    .filter((s) => s !== current)
    .slice(0, 3)
    .map((s) => {
      const opt = STATUS_CHANGE_OPTIONS.find((o) => o.value === s)!;
      return {
        value: s,
        label: opt.label,
        icon: opt.icon,
        tone: (s === 'closed' || s === 'ai_flagged' ? 'danger' : 'default') as 'default' | 'danger',
      };
    });
}

const isEmpty = computed(() => !loading.value && paged.value.length === 0);
</script>

<template>
  <div class="min-h-screen bg-[#f4f6fb] font-sans text-[#1e293b]">
    <div v-if="openDropdown" class="fixed inset-0 z-10" @click="closeDropdowns" />

    <header class="relative z-20 flex items-center justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4 shadow-[0_1px_6px_rgba(0,0,0,0.04)] sm:px-6">
      <div class="min-w-0">
        <h1 class="text-xl font-black leading-tight tracking-tight text-[#192a56]">QUẢN LÝ TIN TUYỂN DỤNG</h1>
        <p class="mt-0.5 text-xs font-medium text-slate-500">
          Theo dõi, kiểm duyệt và quản lý toàn bộ tin tuyển dụng
        </p>
      </div>
      <button
        type="button"
        title="Làm mới danh sách"
        aria-label="Làm mới danh sách"
        :disabled="loading"
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-blue-600 disabled:opacity-50"
        @click="store.refetch()"
      >
        <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': loading }" />
      </button>
    </header>

    <main class="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-5 lg:p-6">
      <section class="space-y-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] sm:p-5">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 class="text-base font-black tracking-tight text-slate-900">Tất cả tin tuyển dụng</h2>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-xs font-medium text-slate-500">Lọc theo trạng thái, cấp bậc và loại hình công việc</p>
            <span class="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-700">
              <Users class="h-3.5 w-3.5" />
              {{ summary.totalApplicants.toLocaleString('vi-VN') }} lượt ứng tuyển
            </span>
          </div>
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
            @click="selectStatus(t.value)"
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
              {{ tabCount(t.value) }}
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
              placeholder="Tìm kiếm theo tiêu đề, công ty..."
              class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 transition focus:border-blue-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <!-- Level filter -->
          <div class="relative">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition"
              :class="filters.jobLevel !== ''
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'"
              @click="toggleDropdown('level')"
            >
              {{ currentLabel('level') }}
              <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
            </button>
            <div
              v-if="openDropdown === 'level'"
              class="absolute left-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in LEVEL_OPTIONS"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                :class="filters.jobLevel === o.value ? 'font-bold text-blue-700' : ''"
                @click="selectLevel(o.value)"
              >{{ o.label }}</button>
            </div>
          </div>
          <!-- Type filter -->
          <div class="relative">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition"
              :class="filters.jobType !== ''
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'"
              @click="toggleDropdown('type')"
            >
              {{ currentLabel('type') }}
              <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
            </button>
            <div
              v-if="openDropdown === 'type'"
              class="absolute left-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in TYPE_OPTIONS"
                :key="o.value"
                type="button"
                class="block w-full px-3 py-1.5 text-left text-sm text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
                :class="filters.jobType === o.value ? 'font-bold text-blue-700' : ''"
                @click="selectType(o.value)"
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
              class="absolute right-0 z-20 mt-1 w-40 rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
            >
              <button
                v-for="o in SORT_OPTIONS"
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
          @click="store.resetFilters()"
        >
          <X class="h-3 w-3" />
          Xoá bộ lọc
        </button>
      </div>
      </section>

      <!-- ===== JOB CARDS GRID ===== -->
      <!-- Loading skeleton (cards) -->
      <div
        v-if="loading && paged.length === 0"
        class="grid grid-cols-1 gap-4 xl:grid-cols-2"
      >
        <div
          v-for="i in 4"
          :key="i"
          class="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
        >
          <div class="flex items-start justify-between">
            <div class="flex items-center gap-3">
              <div class="h-11 w-11 animate-pulse rounded-xl bg-slate-100" />
              <div class="space-y-2">
                <div class="h-3 w-24 animate-pulse rounded bg-slate-100" />
                <div class="h-2.5 w-16 animate-pulse rounded bg-slate-100" />
              </div>
            </div>
            <div class="h-5 w-16 animate-pulse rounded-full bg-slate-100" />
          </div>
          <div class="mt-4 space-y-2">
            <div class="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
            <div class="h-4 w-1/2 animate-pulse rounded bg-slate-100" />
          </div>
          <div class="mt-4 h-5 w-32 animate-pulse rounded bg-slate-100" />
          <div class="mt-3 flex gap-2">
            <div class="h-5 w-12 animate-pulse rounded bg-slate-100" />
            <div class="h-5 w-16 animate-pulse rounded bg-slate-100" />
            <div class="h-5 w-14 animate-pulse rounded bg-slate-100" />
          </div>
          <div class="mt-4 h-px w-full bg-slate-100" />
          <div class="mt-3 flex justify-between">
            <div class="h-4 w-24 animate-pulse rounded bg-slate-100" />
            <div class="h-4 w-20 animate-pulse rounded bg-slate-100" />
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
          class="inline-flex items-center gap-1 rounded-xl bg-red-600 px-4 py-1.5 text-sm font-bold text-white transition hover:bg-red-700"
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
        <p class="text-base font-bold text-slate-900">Không tìm thấy Job nào</p>
        <p class="text-sm text-slate-500">Thử thay đổi bộ lọc hoặc từ khoá tìm kiếm.</p>
        <button
          type="button"
          class="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700 transition hover:bg-blue-100"
          :class="hasActiveFilter()
            ? 'opacity-100 pointer-events-auto'
            : 'pointer-events-none opacity-0 select-none'"
          :aria-hidden="!hasActiveFilter()"
          :tabindex="hasActiveFilter() ? 0 : -1"
          @click="store.resetFilters()"
        >
          <X class="h-3.5 w-3.5" />
          Xoá bộ lọc
        </button>
      </div>

      <!-- Cards grid -->
      <div v-else class="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <article
          v-for="j in paged"
          :key="j.id"
          class="group relative overflow-hidden rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
        >
          <!-- Top: company avatar + meta + status + action -->
          <div class="flex items-start justify-between gap-3">
            <div class="flex min-w-0 items-center gap-3">
              <div
                class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white shadow-sm"
                :style="{ background: companyGradient(j.companyName) }"
              >
                <img
                  v-if="j.companyLogoUrl"
                  :src="j.companyLogoUrl"
                  :alt="j.companyName || 'Logo công ty'"
                  class="h-full w-full rounded-xl object-cover"
                  loading="lazy"
                />
                <span v-else>{{ companyInitial(j.companyName) }}</span>
              </div>
              <div class="min-w-0">
                <p class="flex items-center gap-1.5 truncate text-sm font-bold text-slate-800">
                  <Building2 class="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span class="truncate">{{ j.companyName || '—' }}</span>
                </p>
                <p class="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">
                  <UserRound class="h-3 w-3 shrink-0" />
                  <span class="truncate">Người đăng: {{ j.posterName || j.posterEmail || 'Không rõ' }}</span>
                </p>
                <p class="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                  <TrendingUp class="h-3 w-3" />
                  {{ j.publishedAt ? 'Đăng' : 'Tạo' }} {{ relativeTime(j.publishedAt || j.createdAt) }}
                </p>
              </div>
            </div>
            <div class="flex shrink-0 items-center gap-1.5">
              <JobStatusBadge :status="j.status" />
              <AdminActionMenu :actions="buildActions(j)" />
            </div>
          </div>
          <div v-if="companyStatusLabel(j.companyStatus)" class="mt-3">
            <span class="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-[11px] font-bold text-red-700 ring-1 ring-inset ring-red-200">
              <AlertTriangle class="h-3 w-3" />
              {{ companyStatusLabel(j.companyStatus) }}
            </span>
          </div>

          <!-- Title -->
          <h3 class="mt-3.5 line-clamp-2 text-base font-bold leading-snug text-slate-900">
            {{ j.title }}
          </h3>

          <div v-if="j.hiringStatus !== 'normal' || j.featured" class="mt-2 flex flex-wrap gap-1.5">
            <span v-if="j.hiringStatus !== 'normal'" class="rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-700">
              {{ hiringStatusLabel(j.hiringStatus) }}
            </span>
            <span v-if="j.featured" class="inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2 py-1 text-[11px] font-bold text-violet-700">
              <Star class="h-3 w-3" />
              Tin nổi bật
            </span>
          </div>

          <!-- Salary highlight -->
          <div class="mt-3 inline-flex items-baseline gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1">
            <DollarSign class="h-3.5 w-3.5 text-emerald-600" />
            <span class="text-sm font-bold text-emerald-700">
              <span v-if="j.salaryVisible">{{ formatSalary(j.salaryMin, j.salaryMax, j.salaryCurrency) }}</span>
              <span v-else class="text-emerald-600/70">Thỏa thuận</span>
            </span>
          </div>

          <!-- Meta row -->
          <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600">
            <div class="flex items-center gap-1">
              <MapPin class="h-3.5 w-3.5 text-slate-400" />
              <span>{{ formatLocation(j.location, j.workType) }}</span>
            </div>
            <div v-if="j.jobType" class="flex items-center gap-1">
              <Briefcase class="h-3.5 w-3.5 text-slate-400" />
              <span>{{ JOB_TYPE_LABEL[j.jobType] }}</span>
            </div>
            <div v-if="j.jobLevel" class="flex items-center gap-1">
              <Award class="h-3.5 w-3.5 text-slate-400" />
              <span>{{ JOB_LEVEL_LABEL[j.jobLevel] }}</span>
            </div>
            <div v-if="j.industry" class="flex items-center gap-1">
              <Building2 class="h-3.5 w-3.5 text-slate-400" />
              <span>{{ j.industry }}</span>
            </div>
            <div v-if="formatExperience(j.experienceYearsMin, j.experienceYearsMax)" class="flex items-center gap-1">
              <Award class="h-3.5 w-3.5 text-slate-400" />
              <span>{{ formatExperience(j.experienceYearsMin, j.experienceYearsMax) }}</span>
            </div>
            <div class="flex items-center gap-1" :class="j.deadline && new Date(j.deadline).getTime() < Date.now() ? 'text-rose-600' : ''">
              <Calendar class="h-3.5 w-3.5 text-slate-400" />
              <span>Hạn {{ j.deadline ? formatDate(j.deadline) : 'không giới hạn' }}</span>
            </div>
          </div>

          <!-- Quick status switcher — top 3 status changes ngay trên card -->
          <div class="mt-3 flex items-center gap-1.5">
            <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Đổi sang:
            </span>
            <div class="flex flex-wrap items-center gap-1">
              <button
                v-for="opt in quickStatusOptions(j.status)"
                :key="opt.value"
                type="button"
                class="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition"
                :class="opt.tone === 'danger'
                  ? 'border-slate-200 text-red-600 hover:border-red-300 hover:bg-red-50'
                  : 'border-slate-200 text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700'"
                :title="`Chuyển sang ${opt.label}`"
                @click="askStatusChange(j.id, j.status, opt.value)"
              >
                <component :is="opt.icon" class="h-3 w-3" />
                {{ opt.label }}
              </button>
            </div>
          </div>

          <!-- Footer: applicants/views + view detail -->
          <div class="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
            <div class="flex items-center gap-3 text-xs text-slate-500">
              <div class="flex items-center gap-1">
                <Users class="h-3.5 w-3.5 text-slate-400" />
                <span class="font-bold tabular-nums text-slate-800">{{ j.appliesCount }}</span>
                <span>ứng tuyển</span>
              </div>
              <div class="flex items-center gap-1">
                <Eye class="h-3.5 w-3.5 text-slate-400" />
                <span class="font-bold tabular-nums text-slate-800">{{ j.viewsCount }}</span>
                <span>xem</span>
              </div>
              <div v-if="j.ratingCount > 0" class="flex items-center gap-1">
                <Star class="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                <span class="font-bold tabular-nums text-slate-800">{{ j.ratingAvg ?? '—' }}</span>
                <span>({{ j.ratingCount }})</span>
              </div>
            </div>
            <button
              type="button"
              class="inline-flex items-center gap-0.5 text-xs font-bold text-blue-700 transition hover:gap-1 hover:text-blue-800"
              @click="openViewDetail(j.id)"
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

    <!-- ===== 6. STATUS CHANGE CONFIRM ===== -->
    <ConfirmModal
      :open="pendingStatusChange !== null"
      variant="danger"
      title="Đổi trạng thái Job"
      :message="statusChangeMessage"
      confirm-text="Đổi trạng thái"
      cancel-text="Huỷ"
      :loading="statusChangeLoading"
      :dismissible="!statusChangeLoading"
      @update:open="(v) => { if (!v) cancelStatusChange() }"
      @confirm="confirmStatusChange"
    />

    <!-- ===== 7. VIEW DETAIL MODAL ===== -->
    <AdminModal
      :open="viewJobId !== null"
      :title="viewJob?.title || 'Chi tiết Job'"
      size="lg"
      @update:open="(v) => { if (!v) closeViewDetail() }"
    >
      <div v-if="viewLoading" class="flex items-center justify-center gap-2 py-8" style="color: var(--admin-text-muted);">
        <Loader2 class="h-4 w-4 animate-spin" />
        <span class="text-sm">Đang tải...</span>
      </div>
      <div v-else-if="viewJob" class="space-y-4 text-sm">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Công ty</p>
            <p class="mt-1 font-semibold text-slate-800">{{ viewJob.companyName || '—' }}</p>
            <p
              v-if="viewJob.adminInfo?.companyStatus && viewJob.adminInfo.companyStatus !== 'active'"
              class="mt-1 text-xs font-bold text-red-600"
            >
              {{ companyStatusLabel(viewJob.adminInfo.companyStatus) }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Trạng thái</p>
            <p class="mt-1"><JobStatusBadge :status="viewJob.status" /></p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Người đăng</p>
            <p class="mt-1 font-medium text-slate-800">
              {{ viewJob.adminInfo?.postedByUser?.fullName || viewJob.adminInfo?.postedByUser?.email || '—' }}
            </p>
            <p v-if="viewJob.adminInfo?.postedByUser?.fullName" class="text-xs text-slate-500">
              {{ viewJob.adminInfo.postedByUser.email }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Người phụ trách</p>
            <p class="mt-1 font-medium text-slate-800">
              {{ viewJob.assignedTo ? (viewJob.assignedToUser?.fullName || viewJob.assignedToUser?.email || '—') : 'Chưa phân công' }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Ngành nghề</p>
            <p class="mt-1 text-slate-700">{{ viewJob.industry || '—' }}</p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Loại hình</p>
            <p class="mt-1 text-slate-700">
              {{ viewJob.jobType ? JOB_TYPE_LABEL[viewJob.jobType] : '—' }} /
              {{ viewJob.jobLevel ? JOB_LEVEL_LABEL[viewJob.jobLevel] : '—' }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Kinh nghiệm</p>
            <p class="mt-1 text-slate-700">
              {{ formatExperience(viewJob.experienceYearsMin, viewJob.experienceYearsMax) || 'Không yêu cầu cụ thể' }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Địa điểm</p>
            <p class="mt-1 text-slate-700">{{ formatLocation(viewJob.location, viewJob.workType) }}</p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Lương</p>
            <p class="mt-1 text-slate-700">
              {{ viewJob.salaryVisible ? formatSalary(viewJob.salaryMin, viewJob.salaryMax, viewJob.salaryCurrency) : 'Thỏa thuận' }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Hạn nộp</p>
            <p class="mt-1 tabular-nums text-slate-700">{{ formatDate(viewJob.deadline) || 'Không giới hạn' }}</p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Lượt xem / Ứng tuyển</p>
            <p class="mt-1 tabular-nums text-slate-700">
              {{ viewJob.viewsCount }} / {{ viewJob.appliesCount }}
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Đánh giá</p>
            <p class="mt-1 tabular-nums text-slate-700">
              {{ viewJob.feedbackStats?.average ?? 'Chưa có' }}
              <span v-if="viewJob.feedbackStats?.count">({{ viewJob.feedbackStats.count }} lượt)</span>
            </p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Ngày tạo</p>
            <p class="mt-1 tabular-nums text-slate-700">{{ formatDate(viewJob.createdAt) }}</p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Ngày xuất bản</p>
            <p class="mt-1 tabular-nums text-slate-700">{{ formatDate(viewJob.publishedAt) || 'Chưa xuất bản' }}</p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Cập nhật lần cuối</p>
            <p class="mt-1 tabular-nums text-slate-700">{{ formatDate(viewJob.updatedAt) }}</p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Tình trạng tuyển dụng</p>
            <p class="mt-1 text-slate-700">{{ hiringStatusLabel(viewJob.hiringStatus) || 'Bình thường' }}</p>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wider" style="color: var(--admin-text-muted);">Tin nổi bật</p>
            <p class="mt-1 text-slate-700">
              {{ viewJob.featured ? `Có${viewJob.featuredUntil ? ` đến ${formatDate(viewJob.featuredUntil)}` : ''}` : 'Không' }}
            </p>
          </div>
        </div>
        <div v-if="viewJob.requiredSkills.length" class="border-t border-slate-100 pt-3">
          <p class="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Kỹ năng yêu cầu</p>
          <div class="flex flex-wrap gap-1.5">
            <span v-for="skill in viewJob.requiredSkills" :key="`required-${skill}`" class="rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
              {{ skill }}
            </span>
          </div>
        </div>
        <div v-if="viewJob.niceToHaveSkills.length" class="border-t border-slate-100 pt-3">
          <p class="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">Kỹ năng ưu tiên</p>
          <div class="flex flex-wrap gap-1.5">
            <span v-for="skill in viewJob.niceToHaveSkills" :key="`nice-${skill}`" class="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
              {{ skill }}
            </span>
          </div>
        </div>
        <div v-if="viewJob.description" class="border-t pt-3" style="border-color: var(--admin-border-subtle);">
          <p class="text-xs font-semibold uppercase tracking-wider mb-1" style="color: var(--admin-text-muted);">Mô tả</p>
          <p class="whitespace-pre-wrap text-sm" style="color: var(--admin-text);">{{ viewJob.description }}</p>
        </div>
        <div v-if="viewJob.requirements" class="border-t pt-3" style="border-color: var(--admin-border-subtle);">
          <p class="text-xs font-semibold uppercase tracking-wider mb-1" style="color: var(--admin-text-muted);">Yêu cầu</p>
          <p class="whitespace-pre-wrap text-sm" style="color: var(--admin-text);">{{ viewJob.requirements }}</p>
        </div>
        <div v-if="viewJob.benefits" class="border-t pt-3" style="border-color: var(--admin-border-subtle);">
          <p class="text-xs font-semibold uppercase tracking-wider mb-1" style="color: var(--admin-text-muted);">Quyền lợi</p>
          <p class="whitespace-pre-wrap text-sm" style="color: var(--admin-text);">{{ viewJob.benefits }}</p>
        </div>
      </div>
    </AdminModal>
  </div>
</template>
