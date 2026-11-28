<script setup lang="ts">
/**
 * SubscriptionsView — Dashboard & Quản lý Subscription chính thức (/admin/subscriptions).
 *
 * Kiến trúc tách nhỏ Component (Modular Architecture):
 *  - SubscriptionKpiCards: 3 KPI Cards trên cùng (Doanh thu + Xu hướng ApexChart + Thống kê user).
 *  - SubscriptionPlanCards: SaaS Tier Cards (Crown, Zap, Award, Sparkles), bộ lọc chu kỳ tháng/năm.
 *  - SubscriptionUserCards: Hồ sơ người dùng, bộ lọc đã mua gói, chip trạng thái đang dùng, chi tiêu.
 *  - SubscriptionEntityDetail: Banner thông tin + Biểu đồ cột 6 tháng khi drilldown 1 gói hoặc 1 user.
 *  - SubscriptionTable: Bảng phân trang Server-side, switch tự gia hạn, nút gia hạn & huỷ.
 *  - SubscriptionRenewModal: Modal gia hạn/kích hoạt lại + tự động xử lý xung đột uniq_one_active_sub_per_user.
 *  - SubscriptionCancelModal: Modal xác nhận huỷ gói đăng ký.
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@stores/auth';
import { useToastStore } from '@stores/toast';
import { planApi } from '@/services/plan.api';
import { subscriptionApi } from '@/services/subscription.api';
import { adminUserApi } from '@services/adminUser.api';
import {
  RefreshCw,
  Calendar,
  Layers,
  Package,
  Users,
  Loader2,
} from 'lucide-vue-next';
import type { Plan } from '@/types/plan';
import type { SubscriptionHistoryItem, SubscriptionStatus } from '@/types/billing';
import type { ViewMode, PickerUser } from '@/types/adminSubscription';
import { formatDateShort } from '@/utils/format';
import SubscriptionKpiCards from '@/components/admin/subscriptions/SubscriptionKpiCards.vue';
import SubscriptionPlanCards from '@/components/admin/subscriptions/SubscriptionPlanCards.vue';
import SubscriptionUserCards from '@/components/admin/subscriptions/SubscriptionUserCards.vue';
import SubscriptionEntityDetail from '@/components/admin/subscriptions/SubscriptionEntityDetail.vue';
import SubscriptionTable from '@/components/admin/subscriptions/SubscriptionTable.vue';
import SubscriptionRenewModal from '@/components/admin/subscriptions/SubscriptionRenewModal.vue';
import SubscriptionCancelModal from '@/components/admin/subscriptions/SubscriptionCancelModal.vue';

const auth = useAuthStore();
const toast = useToastStore();
const route = useRoute();

// ============================================================================
// Animation tiến trình (0 → 1) cho con số chạy & biểu đồ mọc lên
// ============================================================================
const animProgress = ref(0);
const barsReady = ref(false);
let rafId: number | null = null;

function triggerCountAnimation(durationMs = 1100) {
  if (rafId !== null) cancelAnimationFrame(rafId);
  animProgress.value = 0;
  barsReady.value = false;

  const start = performance.now();
  requestAnimationFrame(() => {
    barsReady.value = true;
  });

  const step = (now: number) => {
    const elapsed = now - start;
    const t = Math.min(1, elapsed / durationMs);
    animProgress.value = 1 - Math.pow(1 - t, 4);
    if (t < 1) {
      rafId = requestAnimationFrame(step);
    } else {
      animProgress.value = 1;
      rafId = null;
    }
  };
  rafId = requestAnimationFrame(step);
}

onBeforeUnmount(() => {
  if (rafId !== null) cancelAnimationFrame(rafId);
});

// ============================================================================
// Chế độ xem: Tất cả đơn ('all') | Theo gói ('plan') | Theo user ('user')
// ============================================================================
const viewMode = ref<ViewMode>('all');
const selectedPlan = ref<Plan | null>(null);
const selectedUser = ref<PickerUser | null>(null);

// Danh sách gói
const plans = ref<Plan[]>([]);
const plansLoading = ref(false);

async function fetchPlans() {
  plansLoading.value = true;
  try {
    const res = await planApi.list({ includeInactive: true, page: 1, limit: 100 });
    plans.value = res.data;
  } catch {
    plans.value = [];
  } finally {
    plansLoading.value = false;
  }
}

// ============================================================================
// Dữ liệu Tổng quan & Bảng phân trang Server-side
// ============================================================================
const subs = ref<SubscriptionHistoryItem[]>([]);
const totalAllSubs = ref(0);
const loading = ref(false);

const PAGE_SIZE = 7;
const tableRows = ref<SubscriptionHistoryItem[]>([]);
const tablePage = ref(1);
const tableTotal = ref(0);
const tableTotalPages = ref(1);
const tableLoading = ref(false);
const statusFilter = ref<'all' | SubscriptionStatus>('all');

// Dữ liệu chi tiết cho Thực thể đang chọn
const entitySubs = ref<SubscriptionHistoryItem[]>([]);
const entityStatsLoading = ref(false);

async function fetchAllSubscriptions(
  filters: { status?: SubscriptionStatus; userId?: string; planId?: string } = {},
): Promise<{ data: SubscriptionHistoryItem[]; total: number }> {
  const firstPage = await subscriptionApi.list({ ...filters, page: 1, limit: 100 });
  const all = [...firstPage.data];
  const totalPages = firstPage.pagination.totalPages;
  const batchSize = 10;

  for (let firstPageInBatch = 2; firstPageInBatch <= totalPages; firstPageInBatch += batchSize) {
    const lastPageInBatch = Math.min(firstPageInBatch + batchSize - 1, totalPages);
    const pages = Array.from(
      { length: lastPageInBatch - firstPageInBatch + 1 },
      (_, index) => firstPageInBatch + index,
    );
    const results = await Promise.all(
      pages.map((page) => subscriptionApi.list({ ...filters, page, limit: 100 })),
    );
    for (const result of results) all.push(...result.data);
  }

  return { data: all, total: firstPage.pagination.total };
}

async function fetchGlobalStats() {
  const result = await fetchAllSubscriptions();
  subs.value = result.data;
  totalAllSubs.value = result.total;
}

async function fetchTablePage(page = tablePage.value) {
  if (viewMode.value === 'plan' && !selectedPlan.value) return;
  if (viewMode.value === 'user' && !selectedUser.value) return;

  tableLoading.value = true;
  try {
    const res = await subscriptionApi.list({
      page,
      limit: PAGE_SIZE,
      status: statusFilter.value === 'all' ? undefined : statusFilter.value,
      planId: viewMode.value === 'plan' && selectedPlan.value ? selectedPlan.value.id : undefined,
      userId: viewMode.value === 'user' && selectedUser.value ? selectedUser.value.id : undefined,
    });
    tableRows.value = res.data;
    tablePage.value = res.pagination.page;
    tableTotal.value = res.pagination.total;
    tableTotalPages.value = Math.max(1, res.pagination.totalPages);
  } catch {
    tableRows.value = [];
    tableTotal.value = 0;
    tableTotalPages.value = 1;
  } finally {
    tableLoading.value = false;
  }
}

async function fetchEntityStats() {
  if (viewMode.value === 'plan' && selectedPlan.value) {
    entityStatsLoading.value = true;
    try {
      const result = await fetchAllSubscriptions({ planId: selectedPlan.value.id });
      entitySubs.value = result.data;
    } catch (error) {
      entitySubs.value = [];
      const message = error instanceof Error ? error.message : 'Lỗi không xác định';
      toast.error(`Không tải được thống kê subscription: ${message}`);
    } finally {
      entityStatsLoading.value = false;
    }
  } else if (viewMode.value === 'user' && selectedUser.value) {
    entityStatsLoading.value = true;
    try {
      const result = await fetchAllSubscriptions({ userId: selectedUser.value.id });
      entitySubs.value = result.data;
    } catch (error) {
      entitySubs.value = [];
      const message = error instanceof Error ? error.message : 'Lỗi không xác định';
      toast.error(`Không tải được thống kê subscription: ${message}`);
    } finally {
      entityStatsLoading.value = false;
    }
  } else {
    entitySubs.value = [];
  }
}

async function fetchAllData() {
  loading.value = true;
  barsReady.value = false;
  try {
    await Promise.all([
      fetchGlobalStats(),
      fetchPlans(),
      fetchTablePage(tablePage.value),
      fetchEntityStats(),
    ]);
  } catch (error) {
    subs.value = [];
    totalAllSubs.value = 0;
    const message = error instanceof Error ? error.message : 'Lỗi không xác định';
    toast.error(`Không tải được dữ liệu subscription: ${message}`);
  } finally {
    loading.value = false;
    triggerCountAnimation(1150);
  }
}

// ============================================================================
// Chuyển tab & Drill-down trực tiếp
// ============================================================================
function switchViewMode(nextMode: ViewMode) {
  if (viewMode.value === nextMode) {
    if (nextMode === 'plan' && selectedPlan.value) {
      clearEntitySelection();
    } else if (nextMode === 'user' && selectedUser.value) {
      clearEntitySelection();
    }
    return;
  }
  viewMode.value = nextMode;
  statusFilter.value = 'all';
  tablePage.value = 1;

  if (nextMode === 'all') {
    selectedPlan.value = null;
    selectedUser.value = null;
    void fetchTablePage(1);
  } else if (nextMode === 'plan') {
    selectedUser.value = null;
    if (selectedPlan.value) {
      void Promise.all([fetchEntityStats(), fetchTablePage(1)]);
    }
  } else if (nextMode === 'user') {
    selectedPlan.value = null;
    if (selectedUser.value) {
      void Promise.all([fetchEntityStats(), fetchTablePage(1)]);
    } else if (pickerUsers.value.length === 0) {
      void fetchUserPage();
    }
  }
}

function clearEntitySelection() {
  selectedPlan.value = null;
  selectedUser.value = null;
  entitySubs.value = [];
  statusFilter.value = 'all';
  tablePage.value = 1;
  if (viewMode.value === 'user' && pickerUsers.value.length === 0) {
    void fetchUserPage();
  }
}

function selectPlanEntity(plan: Plan) {
  viewMode.value = 'plan';
  selectedPlan.value = plan;
  selectedUser.value = null;
  statusFilter.value = 'all';
  tablePage.value = 1;
  void Promise.all([fetchEntityStats(), fetchTablePage(1)]);
}

function selectUserEntity(user: PickerUser) {
  viewMode.value = 'user';
  selectedUser.value = user;
  selectedPlan.value = null;
  statusFilter.value = 'all';
  tablePage.value = 1;
  void Promise.all([fetchEntityStats(), fetchTablePage(1)]);
}

async function drillDownPlan(planId: string, fallbackRow?: SubscriptionHistoryItem) {
  if (plans.value.length === 0) await fetchPlans();
  const found = plans.value.find((p) => p.id === planId);
  if (found) {
    selectPlanEntity(found);
    return;
  }
  if (fallbackRow) {
    selectPlanEntity({
      id: fallbackRow.planId,
      code: fallbackRow.planCode,
      name: fallbackRow.planName,
      priceVnd: fallbackRow.priceVnd,
      durationDays: fallbackRow.planDurationDays,
      isActive: true,
      targetAudience: 'both',
      features: {},
      createdAt: fallbackRow.startedAt,
      updatedAt: fallbackRow.startedAt,
    } as Plan);
  }
}

async function drillDownUser(row: SubscriptionHistoryItem) {
  const immediateUser: PickerUser = {
    id: row.userId,
    fullName: row.userFullName ?? null,
    avatarUrl: row.userAvatarUrl ?? null,
    role: 'candidate',
    email: row.userEmail,
  };
  selectUserEntity(immediateUser);
  try {
    const u = await adminUserApi.getById(row.userId);
    if (selectedUser.value?.id === row.userId) {
      selectedUser.value = {
        id: u.id,
        fullName: u.fullName ?? row.userFullName ?? null,
        avatarUrl: u.avatarUrl ?? row.userAvatarUrl ?? null,
        role: u.role,
        email: u.email ?? row.userEmail,
      };
    }
  } catch {
    // Keep immediate fallback
  }
}

function selectStatusTab(key: 'all' | SubscriptionStatus) {
  if (statusFilter.value === key) return;
  statusFilter.value = key;
  tablePage.value = 1;
  void fetchTablePage(1);
}

function goToTablePage(p: number) {
  if (p < 1 || p > tableTotalPages.value || p === tablePage.value || tableLoading.value) return;
  tablePage.value = p;
  void fetchTablePage(p);
}

const tableFrom = computed(() =>
  tableTotal.value === 0 ? 0 : (tablePage.value - 1) * PAGE_SIZE + 1,
);
const tableTo = computed(() =>
  Math.min(tablePage.value * PAGE_SIZE, tableTotal.value),
);

// ============================================================================
// Picker Người dùng (phục vụ tab 'user')
// ============================================================================
const userQuery = ref('');
const userRoleFilter = ref<'all' | 'candidate' | 'employer' | 'admin'>('all');
const pickerUsers = ref<PickerUser[]>([]);
const pickerLoading = ref(false);
const userPage = ref(1);
const USER_PAGE_SIZE = 8;
const userTotal = ref(0);
const userTotalPages = ref(1);
let pickerReqSeq = 0;

async function fetchUserPage() {
  const seq = ++pickerReqSeq;
  pickerLoading.value = true;
  try {
    const q = userQuery.value.trim();
    const res = await adminUserApi.list({
      page: userPage.value,
      limit: USER_PAGE_SIZE,
      ...(q.length >= 2 ? { q } : {}),
      ...(userRoleFilter.value !== 'all' ? { role: userRoleFilter.value } : {}),
      sort: 'newest',
    });
    if (seq !== pickerReqSeq) return;
    pickerUsers.value = res.data.map((u) => ({
      id: u.id,
      fullName: u.fullName ?? null,
      avatarUrl: u.avatarUrl ?? null,
      role: u.role,
      email: u.email,
    }));
    userTotal.value = res.pagination.total;
    userTotalPages.value = Math.max(1, Math.ceil(res.pagination.total / USER_PAGE_SIZE));
  } catch {
    if (seq === pickerReqSeq) {
      pickerUsers.value = [];
      userTotal.value = 0;
      userTotalPages.value = 1;
    }
  } finally {
    if (seq === pickerReqSeq) pickerLoading.value = false;
  }
}

function handleUserQueryInput(q: string) {
  userQuery.value = q;
  userPage.value = 1;
  void fetchUserPage();
}

function handleUserRoleChange(r: 'all' | 'candidate' | 'employer' | 'admin') {
  userRoleFilter.value = r;
  userPage.value = 1;
  void fetchUserPage();
}

function handleUserPageChange(p: number) {
  userPage.value = p;
  void fetchUserPage();
}

// ============================================================================
// Hero & Thống kê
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

watch(rangeMonths, () => {
  triggerCountAnimation(850);
});

// ============================================================================
// Actions: Gia hạn / Kích hoạt lại / Huỷ / Tự động gia hạn
// ============================================================================
const renewTarget = ref<SubscriptionHistoryItem | null>(null);
const renewing = ref(false);

const activeSubOfTargetUser = computed(() => {
  if (!renewTarget.value) return null;
  return (
    subs.value.find(
      (s) =>
        s.userId === renewTarget.value?.userId &&
        s.status === 'active' &&
        s.id !== renewTarget.value?.id,
    ) ?? null
  );
});

function openRenew(row: SubscriptionHistoryItem) {
  renewTarget.value = row;
}

function cancelRenew() {
  if (renewing.value) return;
  renewTarget.value = null;
}

async function refreshAfterMutation() {
  await Promise.all([
    fetchTablePage(tablePage.value),
    fetchGlobalStats(),
    fetchEntityStats(),
  ]);
}

async function handleConfirmRenew(payload: { newExpiry: string; autoCancelPrevious: boolean }) {
  if (!renewTarget.value || renewing.value) return;
  const { newExpiry, autoCancelPrevious } = payload;
  if (!newExpiry) {
    toast.error('Chọn ngày hết hạn mới');
    return;
  }
  const dateObj = new Date(newExpiry);
  if (Number.isNaN(dateObj.getTime())) {
    toast.error('Ngày hết hạn không hợp lệ');
    return;
  }
  if (dateObj.getTime() <= Date.now()) {
    toast.error('Ngày hết hạn mới phải sau thời điểm hiện tại');
    return;
  }

  renewing.value = true;
  try {
    const willReactivate = renewTarget.value.status !== 'active';

    if (willReactivate && activeSubOfTargetUser.value && autoCancelPrevious) {
      await subscriptionApi.update(activeSubOfTargetUser.value.id, { status: 'cancelled' });
    }

    await subscriptionApi.update(renewTarget.value.id, {
      expiresAt: dateObj.toISOString(),
      ...(willReactivate ? { status: 'active' as const } : {}),
    });

    const msg = willReactivate
      ? activeSubOfTargetUser.value && autoCancelPrevious
        ? `Đã huỷ gói cũ "${activeSubOfTargetUser.value.planName}" và kích hoạt gói "${renewTarget.value.planName}" đến ${formatDateShort(dateObj.toISOString())}`
        : `Đã kích hoạt lại gói "${renewTarget.value.planName}" đến ${formatDateShort(dateObj.toISOString())}`
      : `Đã gia hạn gói "${renewTarget.value.planName}" đến ${formatDateShort(dateObj.toISOString())}`;

    toast.success(msg);
    renewTarget.value = null;
    await refreshAfterMutation();
  } catch (e: any) {
    const raw = String(e?.response?.data?.message ?? e?.message ?? '');
    if (raw.includes('uniq_one_active_sub_per_user') || raw.includes('23505')) {
      toast.error(
        'Người dùng này đang có gói Đang chạy khác — hãy huỷ gói đó trước khi kích hoạt gói này',
      );
    } else {
      toast.error('Lỗi: ' + raw);
    }
  } finally {
    renewing.value = false;
  }
}

const cancelTarget = ref<SubscriptionHistoryItem | null>(null);
const cancelling = ref(false);

function askCancel(row: SubscriptionHistoryItem) {
  cancelTarget.value = row;
}

function closeCancel() {
  if (cancelling.value) return;
  cancelTarget.value = null;
}

async function handleConfirmCancel(target: SubscriptionHistoryItem) {
  if (cancelling.value) return;
  cancelling.value = true;
  try {
    await subscriptionApi.update(target.id, { status: 'cancelled' });
    toast.success(`Đã huỷ gói "${target.planName}"`);
    cancelTarget.value = null;
    await refreshAfterMutation();
  } catch (e: any) {
    toast.error('Lỗi: ' + (e?.response?.data?.message ?? e.message));
  } finally {
    cancelling.value = false;
  }
}

const togglingId = ref<string | null>(null);

async function handleToggleAutoRenew(row: SubscriptionHistoryItem) {
  if (togglingId.value) return;
  togglingId.value = row.id;
  try {
    const updated = await subscriptionApi.update(row.id, { autoRenew: !row.autoRenew });
    row.autoRenew = updated.autoRenew;
    toast.success(`Đã ${row.autoRenew ? 'bật' : 'tắt'} cờ autoRenew`);
  } catch (e: any) {
    toast.error('Lỗi: ' + (e?.response?.data?.message ?? e.message));
  } finally {
    togglingId.value = null;
  }
}

// Deep-link hỗ trợ: /admin/subscriptions?plan=<id> | ?user=<id>
onMounted(async () => {
  await fetchAllData();
  const planQueryId = route.query.plan as string | undefined;
  const userQueryId = route.query.user as string | undefined;
  if (planQueryId) {
    await drillDownPlan(planQueryId);
  } else if (userQueryId) {
    try {
      const u = await adminUserApi.getById(userQueryId);
      selectUserEntity({
        id: u.id,
        fullName: u.fullName ?? null,
        avatarUrl: u.avatarUrl ?? null,
        role: u.role,
        email: u.email,
      });
    } catch {
      // User not found fallback
    }
  }
});
</script>

<template>
  <div class="font-poppins min-h-screen bg-slate-50/60 px-4 py-6 sm:px-6 sm:py-8">
    <div class="mx-auto max-w-6xl space-y-6">
      <!-- ===== HERO TỔNG QUAN ===== -->
      <div class="rounded-2xl border border-gray-200/80 bg-white p-5 sm:p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div class="flex items-center gap-2 text-xs font-medium text-[#8298b8]">
              <span class="inline-flex items-center gap-1">
                <Calendar class="h-3.5 w-3.5 text-[#2a78d6]" />
                {{ today }}
              </span>
              <span>·</span>
              <span>{{ greeting }}, <strong>{{ auth.user?.fullName ?? 'Admin' }}</strong></span>
            </div>
            <h1 class="mt-1 text-2xl font-bold tracking-tight text-[#0b1533] sm:text-[26px]">
              Thống kê & Quản lý Subscription
            </h1>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <!-- Bộ lọc khoảng thời gian (Đồng bộ Thẻ 2 Xu hướng & Thẻ 3 Người dùng) -->
            <div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              <button
                v-for="opt in RANGE_OPTIONS"
                :key="opt.months"
                type="button"
                class="rounded-lg px-2.5 py-1 text-xs font-medium transition"
                :class="
                  rangeMonths === opt.months
                    ? 'bg-white font-semibold text-[#17243a] shadow-sm'
                    : 'text-[#536a8d] hover:text-[#17243a]'
                "
                @click="rangeMonths = opt.months"
              >
                {{ opt.label }}
              </button>
            </div>

            <!-- Nút refresh -->
            <button
              type="button"
              :disabled="loading"
              class="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 text-xs font-semibold text-[#536a8d] shadow-sm transition hover:border-[#2a78d6] hover:text-[#2a78d6] disabled:opacity-40"
              @click="fetchAllData"
            >
              <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" />
              Tải lại dữ liệu
            </button>
          </div>
        </div>
      </div>

      <!-- Loading skeleton nếu đang tải lần đầu -->
      <div v-if="loading && subs.length === 0" class="flex flex-col items-center justify-center py-20">
        <Loader2 class="h-8 w-8 animate-spin text-[#2a78d6]" />
        <p class="mt-3 text-xs text-[#8298b8]">Đang tải dữ liệu subscription...</p>
      </div>

      <template v-else>
        <!-- ===== HÀNG 1: 3 KPI CARDS ===== -->
        <SubscriptionKpiCards
          :subs="subs"
          :total-all-subs="totalAllSubs"
          :range-months="rangeMonths"
          :anim-progress="animProgress"
          :bars-ready="barsReady"
          @drilldown-plan="drillDownPlan"
        />

        <!-- ===== KHỐI QUẢN LÝ & PHÂN TÍCH HỢP NHẤT (3 TAB) ===== -->
        <div
          class="anim-card rounded-2xl border border-gray-200/80 bg-white p-5 sm:p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)]"
          style="animation-delay: 260ms;"
        >
          <!-- Header khối tab -->
          <div class="flex flex-col gap-4 border-b border-gray-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 class="text-lg font-bold text-[#17243a]">
                <template v-if="viewMode === 'all'">Danh sách Subscription toàn hệ thống</template>
                <template v-else-if="viewMode === 'plan'">
                  {{ selectedPlan ? `Phân tích gói: ${selectedPlan.name}` : 'Duyệt subscription theo Gói dịch vụ' }}
                </template>
                <template v-else-if="viewMode === 'user'">
                  {{ selectedUser ? `Lịch sử gói: ${selectedUser.fullName ?? selectedUser.email}` : 'Duyệt subscription theo Người dùng' }}
                </template>
              </h2>
              <p class="mt-0.5 text-xs text-[#8298b8]">
                <template v-if="viewMode === 'all'">
                  Quản lý tất cả đơn đăng ký: gia hạn ngày hết hạn, huỷ gói hoặc bật/tắt tự động gia hạn
                </template>
                <template v-else-if="viewMode === 'plan'">
                  Xem thống kê doanh thu, tỷ lệ kích hoạt và người dùng của từng gói dịch vụ
                </template>
                <template v-else-if="viewMode === 'user'">
                  Xem chi tiêu trọn đời và danh sách các gói từng đăng ký của ứng viên hoặc nhà tuyển dụng
                </template>
              </p>
            </div>

            <!-- 3 Tabs Switcher -->
            <div class="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition"
                :class="
                  viewMode === 'all'
                    ? 'bg-white text-[#2a78d6] shadow-sm'
                    : 'text-[#536a8d] hover:text-[#17243a]'
                "
                @click="switchViewMode('all')"
              >
                <Layers class="h-3.5 w-3.5" />
                Tất cả đơn
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition"
                :class="
                  viewMode === 'plan'
                    ? 'bg-white text-[#2a78d6] shadow-sm'
                    : 'text-[#536a8d] hover:text-[#17243a]'
                "
                @click="switchViewMode('plan')"
              >
                <Package class="h-3.5 w-3.5" />
                Theo Gói
              </button>
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition"
                :class="
                  viewMode === 'user'
                    ? 'bg-white text-[#2a78d6] shadow-sm'
                    : 'text-[#536a8d] hover:text-[#17243a]'
                "
                @click="switchViewMode('user')"
              >
                <Users class="h-3.5 w-3.5" />
                Theo Người dùng
              </button>
            </div>
          </div>

          <!-- MÀN THEO GÓI (CHƯA CHỌN GÓI) -->
          <SubscriptionPlanCards
            v-if="viewMode === 'plan' && !selectedPlan"
            :plans="plans"
            :subs="subs"
            :loading="plansLoading"
            @select="selectPlanEntity"
          />

          <!-- MÀN THEO USER (CHƯA CHỌN USER) -->
          <SubscriptionUserCards
            v-else-if="viewMode === 'user' && !selectedUser"
            :users="pickerUsers"
            :subs="subs"
            :loading="pickerLoading"
            :user-page="userPage"
            :user-total="userTotal"
            :user-total-pages="userTotalPages"
            @select="selectUserEntity"
            @update:page="handleUserPageChange"
            @query-input="handleUserQueryInput"
            @update:role="handleUserRoleChange"
          />

          <!-- MÀN BẢNG DỮ LIỆU HOẶC CHI TIẾT ENTITY -->
          <div v-else class="mt-5 space-y-5">
            <SubscriptionEntityDetail
              v-if="(viewMode === 'plan' && selectedPlan) || (viewMode === 'user' && selectedUser)"
              :view-mode="viewMode as 'plan' | 'user'"
              :selected-plan="selectedPlan"
              :selected-user="selectedUser"
              :entity-subs="entitySubs"
              :loading="entityStatsLoading"
              @back="clearEntitySelection"
              @to-all="switchViewMode('all')"
            />

            <SubscriptionTable
              :view-mode="viewMode"
              :selected-plan="selectedPlan"
              :selected-user="selectedUser"
              :rows="tableRows"
              :table-loading="tableLoading"
              :status-filter="statusFilter"
              :table-page="tablePage"
              :table-total-pages="tableTotalPages"
              :table-total="tableTotal"
              :table-from="tableFrom"
              :table-to="tableTo"
              :toggling-id="togglingId"
              @update:status-filter="selectStatusTab"
              @page-change="goToTablePage"
              @drilldown-user="drillDownUser"
              @drilldown-plan="drillDownPlan"
              @toggle-auto-renew="handleToggleAutoRenew"
              @open-renew="openRenew"
              @ask-cancel="askCancel"
            />
          </div>
        </div>
      </template>
    </div>

    <!-- ===== MODALS ===== -->
    <SubscriptionRenewModal
      :target="renewTarget"
      :active-sub-of-target-user="activeSubOfTargetUser"
      :renewing="renewing"
      @close="cancelRenew"
      @confirm="handleConfirmRenew"
    />

    <SubscriptionCancelModal
      :target="cancelTarget"
      :cancelling="cancelling"
      @close="closeCancel"
      @confirm="handleConfirmCancel"
    />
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
</style>
