<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useAdminApplicationsStore } from '@stores/adminApplications';
import AdminPagination from '@components/admin/AdminPagination.vue';
import AdminModal from '@components/admin/AdminModal.vue';
import ConfirmModal from '@components/common/ConfirmModal.vue';
import { adminApplicationApi } from '@/services/adminApplication.api';
import { formatDate, relativeTime } from '@/utils/format';
import type {
  AdminApplicationListRow,
  ApplicationDetail,
  ApplicationStatus,
} from '@/types/application';
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  Calendar,
  Eye,
  FileText,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-vue-next';

const store = useAdminApplicationsStore();
const { rows, counts, loading, error, page, pageSize, total, filters } = storeToRefs(store);

onMounted(() => {
  void store.refetch();
  void store.fetchCounts();
});

const statusOptions: { value: ApplicationStatus; label: string }[] = [
  { value: 'pending', label: 'Chờ xử lý' },
  { value: 'viewed', label: 'Đã xem' },
  { value: 'screening', label: 'Sàng lọc' },
  { value: 'interview', label: 'Phỏng vấn' },
  { value: 'offered', label: 'Đã đề nghị' },
  { value: 'hired', label: 'Đã tuyển' },
  { value: 'rejected', label: 'Từ chối' },
  { value: 'withdrawn', label: 'Đã rút' },
];

const statusTabs: { value: ApplicationStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  ...statusOptions,
];

function statusLabel(status: ApplicationStatus): string {
  return statusOptions.find((option) => option.value === status)?.label ?? status;
}

function statusClass(status: ApplicationStatus): string {
  switch (status) {
    case 'pending': return 'bg-amber-50 text-amber-700 ring-amber-200';
    case 'viewed': return 'bg-slate-100 text-slate-700 ring-slate-200';
    case 'screening': return 'bg-blue-50 text-blue-700 ring-blue-200';
    case 'interview': return 'bg-violet-50 text-violet-700 ring-violet-200';
    case 'offered': return 'bg-indigo-50 text-indigo-700 ring-indigo-200';
    case 'hired': return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
    case 'rejected': return 'bg-rose-50 text-rose-700 ring-rose-200';
    case 'withdrawn': return 'bg-slate-100 text-slate-500 ring-slate-200';
  }
}

function statusDotClass(status: ApplicationStatus | 'all'): string {
  switch (status) {
    case 'all': return 'bg-slate-400';
    case 'pending': return 'bg-amber-500';
    case 'viewed': return 'bg-slate-500';
    case 'screening': return 'bg-blue-500';
    case 'interview': return 'bg-violet-500';
    case 'offered': return 'bg-indigo-500';
    case 'hired': return 'bg-emerald-500';
    case 'rejected': return 'bg-rose-500';
    case 'withdrawn': return 'bg-slate-400';
  }
}

function statusCount(status: ApplicationStatus | 'all'): number | null {
  if (!counts.value) return null;
  return status === 'all' ? counts.value.total : counts.value.byStatus[status];
}

function candidateInitial(row: AdminApplicationListRow): string {
  const name = row.candidateName?.trim();
  if (name) return name.slice(0, 1).toUpperCase();
  return (row.candidateEmail?.trim().slice(0, 1) || '?').toUpperCase();
}

function matchLabel(row: AdminApplicationListRow): string {
  if (row.aiMatchScore !== null) {
    const score = Number(row.aiMatchScore);
    return Number.isFinite(score) ? `${Math.round(score)}%` : '—';
  }
  if (row.aiMatchReason === 'quota_exceeded') return 'Hết quota AI';
  if (row.aiMatchReason === 'failed') return 'AI lỗi';
  return 'Đang chờ';
}

const searchInput = ref(filters.value.q);
let searchTimeout: ReturnType<typeof setTimeout> | null = null;
watch(searchInput, (value) => {
  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    searchTimeout = null;
    store.setSearch(value.trim());
  }, 400);
});
watch(() => filters.value.q, (value) => {
  if (searchInput.value !== value) searchInput.value = value;
});

const hasActiveFilter = computed(() => filters.value.q !== '' || filters.value.status !== 'all');

function clearFilters(): void {
  searchInput.value = '';
  store.setSearch('');
  store.setStatus('all');
}

const pendingStatusChange = ref<{
  row: AdminApplicationListRow;
  nextStatus: ApplicationStatus;
} | null>(null);
const statusChangeLoading = ref(false);
const statusChangeMessage = computed(() => {
  const pending = pendingStatusChange.value;
  if (!pending) return '';
  return `Đổi trạng thái hồ sơ của ${pending.row.candidateName || pending.row.candidateEmail || 'ứng viên'} ` +
    `từ “${statusLabel(pending.row.status)}” sang “${statusLabel(pending.nextStatus)}”?`;
});
const statusChangeVariant = computed<'default' | 'danger'>(() =>
  pendingStatusChange.value?.nextStatus === 'rejected' ? 'danger' : 'default',
);

function onStatusSelection(row: AdminApplicationListRow, event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const nextStatus = target.value as ApplicationStatus;
  target.value = row.status;
  if (nextStatus !== row.status) pendingStatusChange.value = { row, nextStatus };
}

async function confirmStatusChange(): Promise<void> {
  const pending = pendingStatusChange.value;
  if (!pending || statusChangeLoading.value) return;
  statusChangeLoading.value = true;
  try {
    const updated = await store.updateStatus(pending.row.id, pending.nextStatus);
    if (updated) pendingStatusChange.value = null;
  } finally {
    statusChangeLoading.value = false;
  }
}

const detailRow = ref<AdminApplicationListRow | null>(null);
const detail = ref<ApplicationDetail | null>(null);
const detailLoading = ref(false);
const detailError = ref<string | null>(null);

async function openDetail(row: AdminApplicationListRow): Promise<void> {
  detailRow.value = row;
  detail.value = null;
  detailError.value = null;
  detailLoading.value = true;
  try {
    detail.value = await adminApplicationApi.detail(row.id);
  } catch (e) {
    detailError.value = e instanceof Error ? e.message : 'Không tải được chi tiết hồ sơ';
  } finally {
    detailLoading.value = false;
  }
}

function closeDetail(): void {
  detailRow.value = null;
  detail.value = null;
  detailError.value = null;
}
</script>

<template>
  <div class="min-h-screen bg-[#f4f6fb] font-sans text-[#1e293b]">
    <header class="relative z-20 flex items-center justify-between gap-4 border-b border-slate-100 bg-white px-5 py-4 shadow-[0_1px_6px_rgba(0,0,0,0.04)] sm:px-6">
      <div class="min-w-0">
        <h1 class="text-xl font-black leading-tight tracking-tight text-[#192a56]">QUẢN LÝ ỨNG TUYỂN</h1>
        <p class="mt-0.5 text-xs font-medium text-slate-500">
          Theo dõi hồ sơ, mức độ phù hợp và tiến trình tuyển dụng
        </p>
      </div>
      <button
        type="button"
        title="Làm mới danh sách"
        aria-label="Làm mới danh sách"
        :disabled="loading"
        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 transition hover:bg-slate-200 hover:text-blue-600 disabled:opacity-50"
        @click="store.refetch(); store.fetchCounts()"
      >
        <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': loading }" />
      </button>
    </header>

    <main class="mx-auto w-full max-w-[1600px] space-y-5 p-4 sm:p-5 lg:p-6">
      <section class="space-y-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_2px_12px_rgba(0,0,0,0.04)] sm:p-5">
        <div>
          <h2 class="text-base font-black tracking-tight text-slate-900">Tất cả hồ sơ ứng tuyển</h2>
          <p class="mt-0.5 text-xs font-medium text-slate-500">Lọc theo trạng thái hoặc tìm ứng viên, vị trí và công ty</p>
        </div>

        <div class="-mx-1 overflow-x-auto px-1">
          <div class="flex min-w-max items-center gap-2 pb-1 sm:flex-wrap sm:min-w-0 sm:pb-0">
            <button
              v-for="tab in statusTabs"
              :key="tab.value"
              type="button"
              class="group inline-flex items-center gap-2 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition"
              :class="filters.status === tab.value
                ? 'border-[#192a56] bg-[#192a56] text-white shadow-sm'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700'"
              @click="store.setStatus(tab.value)"
            >
              <span
                class="h-1.5 w-1.5 rounded-full"
                :class="filters.status === tab.value ? 'bg-white' : statusDotClass(tab.value)"
              />
              {{ tab.label }}
              <span
                v-if="statusCount(tab.value) !== null"
                class="rounded-lg px-1.5 py-0.5 text-[11px] tabular-nums"
                :class="filters.status === tab.value
                  ? 'bg-white/20 text-white'
                  : 'bg-white text-slate-600 group-hover:bg-blue-100 group-hover:text-blue-700'"
              >
                {{ statusCount(tab.value) }}
              </span>
            </button>
          </div>
        </div>

        <div class="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
          <div class="relative w-full sm:max-w-md">
            <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              v-model="searchInput"
              type="search"
              placeholder="Tìm ứng viên, email, vị trí hoặc công ty..."
              class="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-700 placeholder:text-slate-400 transition focus:border-blue-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              @keydown.enter="store.setSearch(searchInput.trim())"
            />
          </div>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold text-blue-700 transition hover:bg-blue-50 sm:ml-auto"
            :class="hasActiveFilter ? '' : 'pointer-events-none select-none opacity-0'"
            :aria-hidden="!hasActiveFilter"
            :tabindex="hasActiveFilter ? 0 : -1"
            @click="clearFilters"
          >
            <X class="h-3 w-3" />
            Xoá bộ lọc
          </button>
        </div>
      </section>

      <div
        v-if="loading && rows.length === 0"
        class="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
      >
        <div v-for="i in 6" :key="i" class="flex items-center gap-4 border-b border-slate-100 px-5 py-4 last:border-b-0">
          <div class="h-10 w-10 animate-pulse rounded-xl bg-slate-100" />
          <div class="flex-1 space-y-2">
            <div class="h-3 w-40 animate-pulse rounded bg-slate-100" />
            <div class="h-3 w-64 animate-pulse rounded bg-slate-100" />
          </div>
          <div class="h-6 w-20 animate-pulse rounded-lg bg-slate-100" />
          <div class="h-6 w-16 animate-pulse rounded-lg bg-slate-100" />
        </div>
      </div>

      <div
        v-else-if="error"
        class="flex flex-col items-center justify-center gap-3 rounded-2xl border border-red-100 bg-red-50/50 px-6 py-16 text-center"
      >
        <AlertCircle class="h-8 w-8 text-red-500" />
        <p class="text-sm font-medium text-red-700">{{ error }}</p>
        <button
          type="button"
          class="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700"
          @click="store.refetch()"
        >Thử lại</button>
      </div>

      <div
        v-else-if="rows.length === 0"
        class="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-20 text-center shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
      >
        <div class="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50">
          <FileText class="h-7 w-7 text-blue-600" />
        </div>
        <p class="text-base font-bold text-slate-900">Không tìm thấy hồ sơ ứng tuyển</p>
        <p class="text-sm text-slate-500">Thử đổi trạng thái hoặc nội dung tìm kiếm.</p>
        <button
          v-if="hasActiveFilter"
          type="button"
          class="mt-1 inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700 hover:bg-blue-100"
          @click="clearFilters"
        >
          <X class="h-3.5 w-3.5" />
          Xoá bộ lọc
        </button>
      </div>

      <div
        v-else
        class="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-[0_2px_12px_rgba(0,0,0,0.04)]"
      >
        <div class="overflow-x-auto">
          <table class="w-full min-w-[980px] text-left">
            <thead class="border-b border-slate-100 bg-slate-50/80">
              <tr class="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th class="px-5 py-3">Ứng viên</th>
                <th class="px-5 py-3">Vị trí / Công ty</th>
                <th class="px-5 py-3">Trạng thái</th>
                <th class="px-5 py-3">AI Match</th>
                <th class="px-5 py-3">Ngày nộp</th>
                <th class="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="row in rows" :key="row.id" class="transition hover:bg-slate-50/70">
                <td class="px-5 py-4">
                  <div class="flex min-w-[220px] items-center gap-3">
                    <div class="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-blue-50 text-sm font-bold text-blue-700">
                      <img
                        v-if="row.candidateAvatarUrl"
                        :src="row.candidateAvatarUrl"
                        :alt="row.candidateName || 'Ứng viên'"
                        class="h-full w-full object-cover"
                        loading="lazy"
                      />
                      <span v-else>{{ candidateInitial(row) }}</span>
                    </div>
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5">
                        <p class="truncate text-sm font-bold text-slate-900">
                          {{ row.candidateName || 'Chưa cập nhật tên' }}
                        </p>
                        <span
                          v-if="row.isAnonymous"
                          class="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500"
                          title="Danh tính được ẩn với nhà tuyển dụng"
                        >Ẩn danh</span>
                      </div>
                      <p class="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                        <Mail class="h-3 w-3 shrink-0" />
                        {{ row.candidateEmail || 'Không có email' }}
                      </p>
                      <p v-if="row.cvTitle" class="mt-1 flex items-center gap-1 truncate text-[11px] text-slate-400">
                        <FileText class="h-3 w-3 shrink-0" />
                        {{ row.cvTitle }}
                      </p>
                    </div>
                  </div>
                </td>
                <td class="px-5 py-4">
                  <p class="max-w-[260px] truncate text-sm font-semibold text-slate-800">
                    {{ row.jobTitle || 'Tin tuyển dụng đã gỡ' }}
                  </p>
                  <p class="mt-1 flex items-center gap-1 truncate text-xs text-slate-500">
                    <Building2 class="h-3 w-3 shrink-0" />
                    {{ row.companyName || 'Không rõ công ty' }}
                  </p>
                </td>
                <td class="px-5 py-4">
                  <span class="inline-flex whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-bold ring-1 ring-inset" :class="statusClass(row.status)">
                    {{ statusLabel(row.status) }}
                  </span>
                  <p v-if="row.stage" class="mt-1 max-w-[140px] truncate text-[11px] text-slate-400" :title="row.stage">
                    {{ row.stage }}
                  </p>
                </td>
                <td class="px-5 py-4">
                  <span
                    class="inline-flex items-center gap-1 text-sm font-bold tabular-nums"
                    :class="row.aiMatchScore !== null ? 'text-violet-700' : 'text-slate-400'"
                  >
                    <Sparkles v-if="row.aiMatchScore !== null" class="h-3.5 w-3.5" />
                    {{ matchLabel(row) }}
                  </span>
                </td>
                <td class="px-5 py-4">
                  <p class="whitespace-nowrap text-xs font-semibold text-slate-700">{{ formatDate(row.appliedAt) }}</p>
                  <p class="mt-1 whitespace-nowrap text-[11px] text-slate-400">{{ relativeTime(row.appliedAt) }}</p>
                </td>
                <td class="px-5 py-4">
                  <div class="flex items-center justify-end gap-2">
                    <select
                      :value="row.status"
                      :aria-label="`Đổi trạng thái hồ sơ ${row.candidateName || row.id}`"
                      class="max-w-[128px] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-500/20"
                      @change="onStatusSelection(row, $event)"
                    >
                      <option v-for="option in statusOptions" :key="option.value" :value="option.value">
                        {{ option.label }}
                      </option>
                    </select>
                    <button
                      type="button"
                      class="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-bold text-blue-700 transition hover:bg-blue-50"
                      @click="openDetail(row)"
                    >
                      <Eye class="h-3.5 w-3.5" />
                      Chi tiết
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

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

    <AdminModal
      :open="detailRow !== null"
      :title="detail?.jobTitle || 'Chi tiết hồ sơ ứng tuyển'"
      size="lg"
      @update:open="(open) => { if (!open) closeDetail() }"
    >
      <div v-if="detailLoading" class="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
        <Loader2 class="h-4 w-4 animate-spin" />
        Đang tải chi tiết...
      </div>
      <div v-else-if="detailError" class="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
        {{ detailError }}
      </div>
      <div v-else-if="detail && detailRow" class="space-y-5 text-sm">
        <section class="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
          <h3 class="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Ứng viên</h3>
          <p class="font-bold text-slate-900">{{ detailRow.candidateName || 'Chưa cập nhật tên' }}</p>
          <p class="mt-1 text-slate-600">{{ detailRow.candidateEmail || 'Không có email' }}</p>
          <p v-if="detailRow.isAnonymous" class="mt-2 text-xs text-slate-500">Hồ sơ ẩn danh với nhà tuyển dụng.</p>
        </section>

        <section class="grid gap-3 sm:grid-cols-2">
          <div class="rounded-xl border border-slate-100 p-4">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Công ty</p>
            <p class="mt-1 font-semibold text-slate-800">{{ detail.companyName || detailRow.companyName || '—' }}</p>
          </div>
          <div class="rounded-xl border border-slate-100 p-4">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Trạng thái / Vòng</p>
            <p class="mt-1 font-semibold text-slate-800">{{ statusLabel(detail.status) }}</p>
            <p v-if="detail.stage" class="mt-1 text-xs text-slate-500">{{ detail.stage }}</p>
          </div>
          <div class="rounded-xl border border-slate-100 p-4">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">Thời gian</p>
            <p class="mt-1 text-slate-700">Nộp {{ formatDate(detail.appliedAt) }}</p>
            <p class="mt-1 text-xs text-slate-500">Cập nhật {{ formatDate(detail.updatedAt) }}</p>
          </div>
          <div class="rounded-xl border border-slate-100 p-4">
            <p class="text-xs font-bold uppercase tracking-wider text-slate-500">AI Match</p>
            <p class="mt-1 font-bold text-violet-700">
              {{ detail.aiMatchScore !== null ? `${Math.round(Number(detail.aiMatchScore))}%` : matchLabel(detailRow) }}
            </p>
            <p v-if="detail.aiMatchReasoning?.reason && detail.aiMatchReasoning.reason !== 'success'" class="mt-1 text-xs text-slate-500">
              {{ detail.aiMatchReasoning.reason === 'quota_exceeded' ? 'Không đủ quota AI' : 'AI chưa hoàn tất chấm điểm' }}
            </p>
          </div>
        </section>

        <section v-if="detail.cv || detailRow.cvUrl" class="rounded-xl border border-slate-100 p-4">
          <h3 class="mb-2 flex items-center gap-2 font-bold text-slate-800">
            <FileText class="h-4 w-4 text-blue-600" />
            CV đã nộp
          </h3>
          <a
            v-if="detail.cv?.url || detailRow.cvUrl"
            :href="detail.cv?.url || detailRow.cvUrl || undefined"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline"
          >
            {{ detail.cv?.title || detailRow.cvTitle || 'Mở CV' }}
            <ArrowUpRight class="h-3.5 w-3.5" />
          </a>
          <p v-else class="text-sm text-slate-500">{{ detail.cv?.title || detailRow.cvTitle || 'Không có tệp CV' }}</p>
        </section>

        <section v-if="detail.coverLetter" class="rounded-xl border border-slate-100 p-4">
          <h3 class="mb-2 font-bold text-slate-800">Thư giới thiệu</h3>
          <p class="whitespace-pre-wrap leading-relaxed text-slate-600">{{ detail.coverLetter }}</p>
        </section>

        <section v-if="detail.aiMatchReasoning?.rationale || detail.aiMatchReasoning?.strengths?.length || detail.aiMatchReasoning?.concerns?.length" class="rounded-xl border border-violet-100 bg-violet-50/50 p-4">
          <h3 class="mb-2 flex items-center gap-2 font-bold text-violet-900">
            <Sparkles class="h-4 w-4" />
            Nhận xét AI
          </h3>
          <p v-if="detail.aiMatchReasoning.rationale" class="text-sm leading-relaxed text-violet-900/80">
            {{ detail.aiMatchReasoning.rationale }}
          </p>
          <div v-if="detail.aiMatchReasoning.strengths?.length" class="mt-3">
            <p class="text-xs font-bold text-emerald-700">Điểm phù hợp</p>
            <ul class="mt-1 list-inside list-disc text-sm text-slate-700">
              <li v-for="item in detail.aiMatchReasoning.strengths" :key="item">{{ item }}</li>
            </ul>
          </div>
          <div v-if="detail.aiMatchReasoning.concerns?.length" class="mt-3">
            <p class="text-xs font-bold text-amber-700">Cần lưu ý</p>
            <ul class="mt-1 list-inside list-disc text-sm text-slate-700">
              <li v-for="item in detail.aiMatchReasoning.concerns" :key="item">{{ item }}</li>
            </ul>
          </div>
        </section>

        <section v-if="detail.interview" class="rounded-xl border border-blue-100 bg-blue-50/50 p-4">
          <h3 class="mb-2 flex items-center gap-2 font-bold text-blue-900">
            <Calendar class="h-4 w-4" />
            Lịch phỏng vấn gần nhất
          </h3>
          <p class="text-sm text-slate-700">{{ formatDate(detail.interview.scheduledAt) }} · {{ detail.interview.interviewType || 'Phỏng vấn' }}</p>
          <p v-if="detail.interview.location || detail.interview.meetingLink" class="mt-1 text-xs text-slate-500">
            {{ detail.interview.location || detail.interview.meetingLink }}
          </p>
        </section>
      </div>
    </AdminModal>

    <ConfirmModal
      :open="pendingStatusChange !== null"
      :variant="statusChangeVariant"
      title="Cập nhật trạng thái hồ sơ"
      :message="statusChangeMessage"
      confirm-text="Cập nhật"
      cancel-text="Huỷ"
      :loading="statusChangeLoading"
      :dismissible="!statusChangeLoading"
      @update:open="(open) => { if (!open) pendingStatusChange = null }"
      @confirm="confirmStatusChange"
    />
  </div>
</template>
