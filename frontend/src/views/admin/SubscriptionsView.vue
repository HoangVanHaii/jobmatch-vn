<script setup lang="ts">
/**
 * SubscriptionsView — trang quản lý Subscription cho Admin (/admin/subscriptions).
 *
 * Flow (master-detail):
 *   1. Chọn chiều xem ở hero: THEO GÓI hoặc THEO NGƯỜI DÙNG.
 *   2. Picker phân trang duyệt tự do: gói (lọc tên/mã/trạng thái client) hoặc
 *      user (GET /admin/users — search tên/email + filter role, BE phân trang).
 *   3. Chi tiết: header thực thể + KPI (Tổng/Đang chạy/Hết hạn/Đã huỷ/Chờ)
 *      + biểu đồ cột "Giá trị đăng ký theo tháng" (apexcharts, 6 tháng)
 *      + bảng subscription của thực thể đó (lọc trạng thái + phân trang client).
 *
 * Data: GET /subscriptions (admin) — filter planId/userId, limit 100 cho phần
 * chi tiết (stats + bảng tính client-side). Trên 100 sub/thực thể cần BE bổ
 * sung endpoint summary + pagination riêng. Status từ BE là "effective status"
 * (sub DB='active' nhưng quá hạn đã được BE tính là Hết hạn). BE admin list
 * JOIN users/user_profiles → trả userFullName/userAvatarUrl/userEmail để
 * bảng hiện user thật (fallback UUID rút gọn nếu thiếu profile).
 *
 * Design: cùng ngôn ngữ trang Plans (design system candidate) — hero gradient
 * blue + decorative panels, pill trắng rounded-2xl, tile KPI glass, modal
 * gradient. Biểu đồ: 1 series màu xanh #2a78d6 (single-hue, không legend),
 * grid/label trung tính.
 */
import { ref, computed, watch, onMounted, markRaw, nextTick } from 'vue';
import { useRoute } from 'vue-router';
import VueApexCharts from 'vue3-apexcharts';
import dayjs from 'dayjs';
import { useToastStore } from '@stores/toast';
import { planApi } from '@/services/plan.api';
import { subscriptionApi } from '@/services/subscription.api';
import { adminUserApi } from '@services/adminUser.api';
import {
  Sparkles, Loader2, Package, CalendarClock, Ban, Search,
  ChevronLeft, ChevronRight, ChevronRight as ChevronRightIcon, ArrowLeft,
} from 'lucide-vue-next';
import type { Plan } from '@/types/plan';
import type {
  SubscriptionHistoryItem,
  SubscriptionStatus,
} from '@/types/billing';

const toast = useToastStore();
const route = useRoute();
const apexchart = markRaw(VueApexCharts);

// ============================================================================
// Chế độ xem: theo gói / theo người dùng
// ============================================================================
type PickMode = 'plan' | 'user';
const mode = ref<PickMode>('plan');
const MODE_TABS: { value: PickMode; label: string }[] = [
  { value: 'plan', label: 'Theo gói' },
  { value: 'user', label: 'Theo người dùng' },
];

// ============================================================================
// Lựa chọn hiện tại (detail view)
// ============================================================================
const selectedPlan = ref<Plan | null>(null);
const selectedUser = ref<PickerUser | null>(null);
const hasSelection = computed(() => !!(selectedPlan.value || selectedUser.value));

// ============================================================================
// Picker — theo gói (lọc client trên danh sách plans)
// ============================================================================
const plans = ref<Plan[]>([]);
const planQuery = ref('');

const planResults = computed(() => {
  const q = planQuery.value.trim().toLowerCase();
  if (!q) return plans.value;
  return plans.value.filter(
    (p) => p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q),
  );
});

// Lọc trạng thái + phân trang client-side (plans ít — 1 fetch limit 100 là đủ)
const planStatusFilter = ref<'all' | 'active' | 'hidden'>('all');
const planLabel = computed(() =>
  planQuery.value.trim() ? `Kết quả cho "${planQuery.value.trim()}"` : 'Tất cả gói',
);
const filteredPlans = computed(() =>
  planStatusFilter.value === 'all'
    ? planResults.value
    : planResults.value.filter((p) =>
        planStatusFilter.value === 'active'
          ? p.isActive !== false
          : p.isActive === false,
      ),
);
const PLAN_PAGE_SIZE = 8;
const planPage = ref(1);
const planTotalPages = computed(() =>
  Math.max(1, Math.ceil(filteredPlans.value.length / PLAN_PAGE_SIZE)),
);
const pagedPlans = computed(() =>
  filteredPlans.value.slice(
    (planPage.value - 1) * PLAN_PAGE_SIZE,
    planPage.value * PLAN_PAGE_SIZE,
  ),
);
watch(planQuery, () => {
  planPage.value = 1;
});
watch(planStatusFilter, () => {
  planPage.value = 1;
});

/** Danh sách gói cho picker (1 lần lúc mount, gồm cả gói ẩn). */
async function fetchPlans() {
  try {
    const res = await planApi.list({ includeInactive: true, page: 1, limit: 100 });
    plans.value = res.data;
  } catch {
    // Picker là entry point — lỗi thì báo toast, user bấm Làm mới thử lại.
    toast.error('Không tải được danh sách gói');
  }
}

// ============================================================================
// Picker — theo người dùng (GET /admin/users: q khớp tên HOẶC email, có list
// gợi ý mặc định). Render INLINE dưới input — không dùng dropdown absolute
// để tránh bị cắt bởi overflow-hidden của section.
// ============================================================================
interface PickerUser {
  id: string;
  fullName: string | null;
  avatarUrl: string | null;
  role: 'candidate' | 'employer' | 'admin';
  email?: string;
}

const userQuery = ref('');
const userRoleFilter = ref<'all' | 'candidate' | 'employer' | 'admin'>('all');
const pickerUsers = ref<PickerUser[]>([]);
const pickerLoading = ref(false);
const userPage = ref(1);
const USER_PAGE_SIZE = 8;
const userTotal = ref(0);
const userTotalPages = ref(1);
const pickerLabel = computed(() =>
  userQuery.value.trim().length >= 2
    ? `Kết quả cho "${userQuery.value.trim()}"`
    : 'Tất cả người dùng',
);

/** Seq guard — response của request chậm hơn không được ghi đè request mới. */
let pickerReqSeq = 0;
let pickerTimer: ReturnType<typeof setTimeout> | null = null;

const mapAdminUsers = (
  rows: {
    id: string;
    fullName?: string | null;
    avatarUrl?: string | null;
    role: 'candidate' | 'employer' | 'admin';
    email?: string;
  }[],
): PickerUser[] =>
  rows.map((u) => ({
    id: u.id,
    fullName: u.fullName ?? null,
    avatarUrl: u.avatarUrl ?? null,
    role: u.role,
    email: u.email,
  }));

/**
 * GET /admin/users — phân trang server-side + filter q/role do BE xử lý.
 * Mặc định (không gõ gì) = duyệt toàn bộ user, mới nhất trước.
 */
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
    pickerUsers.value = mapAdminUsers(res.data);
    userTotal.value = res.pagination.total;
    userTotalPages.value = Math.max(
      1,
      Math.ceil(res.pagination.total / USER_PAGE_SIZE),
    );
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

function onUserQueryInput() {
  if (pickerTimer) clearTimeout(pickerTimer);
  pickerTimer = setTimeout(() => {
    userPage.value = 1;
    void fetchUserPage();
  }, 300);
}

function goUserPage(p: number) {
  if (p < 1 || p > userTotalPages.value || p === userPage.value) return;
  userPage.value = p;
  fetchUserPage();
}

// ============================================================================
// Pagination UI kiểu "Hiển thị X–Y trong Z" + dãy số trang (tham chiếu shadcn)
// ============================================================================
function pageItems(totalPages: number, current: number): (number | 'dots')[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const out: (number | 'dots')[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(totalPages - 1, current + 1);
  if (start > 2) out.push('dots');
  for (let p = start; p <= end; p++) out.push(p);
  if (end < totalPages - 1) out.push('dots');
  out.push(totalPages);
  return out;
}

const userPageItems = computed(() => pageItems(userTotalPages.value, userPage.value));
const userRange = computed(() => ({
  start: (userPage.value - 1) * USER_PAGE_SIZE + 1,
  end: Math.min(userPage.value * USER_PAGE_SIZE, userTotal.value),
}));

const planPageItems = computed(() => pageItems(planTotalPages.value, planPage.value));
const planRange = computed(() => ({
  start: (planPage.value - 1) * PLAN_PAGE_SIZE + 1,
  end: Math.min(planPage.value * PLAN_PAGE_SIZE, filteredPlans.value.length),
}));

const detailPageItems = computed(() => pageItems(totalPages.value, detailPage.value));
const detailRange = computed(() => ({
  start: (detailPage.value - 1) * PAGE_SIZE + 1,
  end: Math.min(detailPage.value * PAGE_SIZE, filteredSubs.value.length),
}));

// ============================================================================
// Chọn thực thể + tải chi tiết
// ============================================================================
const detailSubs = ref<SubscriptionHistoryItem[]>([]);
const detailLoading = ref(false);

function selectPlan(p: Plan) {
  selectedPlan.value = p;
  selectedUser.value = null;
  resetDetailState();
  fetchDetail();
}

function selectUser(u: PickerUser) {
  selectedUser.value = u;
  selectedPlan.value = null;
  resetDetailState();
  fetchDetail();
}

/** Về màn picker — giữ chế độ mode hiện tại. */
function clearSelection() {
  selectedPlan.value = null;
  selectedUser.value = null;
  detailSubs.value = [];
  statusFilter.value = 'all';
  detailPage.value = 1;
}

watch(mode, () => {
  clearSelection();
  planQuery.value = '';
  planPage.value = 1;
  planStatusFilter.value = 'all';
  userQuery.value = '';
  userRoleFilter.value = 'all';
  userPage.value = 1;
  if (mode.value === 'user') void fetchUserPage();
});

async function fetchDetail() {
  detailLoading.value = true;
  try {
    const res = await subscriptionApi.list({
      page: 1,
      limit: 100, // stats + bảng tính client-side; >100 cần BE bổ sung sau
      ...(selectedPlan.value ? { planId: selectedPlan.value.id } : {}),
      ...(selectedUser.value ? { userId: selectedUser.value.id } : {}),
    });
    detailSubs.value = res.data;
  } catch (e: any) {
    toast.error('Không tải được subscription: ' + e.message);
  } finally {
    detailLoading.value = false;
  }
}

// ============================================================================
// Chi tiết — KPI theo trạng thái
// ============================================================================
const stats = computed(() => {
  const s = { total: detailSubs.value.length, active: 0, expired: 0, cancelled: 0, pending: 0 };
  for (const row of detailSubs.value) s[row.status]++;
  return s;
});

const KPI_TILES = computed(() => [
  { label: 'Tổng', value: stats.value.total, dot: 'bg-[#17243a]' },
  { label: 'Đang chạy', value: stats.value.active, dot: 'bg-[#2563EB]' },
  { label: 'Hết hạn', value: stats.value.expired, dot: 'bg-gray-400' },
  { label: 'Đã huỷ', value: stats.value.cancelled, dot: 'bg-[#dc2626]' },
  { label: 'Chờ xử lý', value: stats.value.pending, dot: 'bg-[#d97706]' },
]);

// ============================================================================
// Chi tiết — biểu đồ "Giá trị đăng ký theo tháng" (6 tháng, 1 series blue)
// ============================================================================
const MONTHS_COUNT = 6;

const chartCategories = computed(() =>
  Array.from({ length: MONTHS_COUNT }, (_, i) =>
    dayjs().subtract(MONTHS_COUNT - 1 - i, 'month').format('MM/YYYY'),
  ),
);

const chartSeries = computed(() => {
  const buckets = Array<number>(MONTHS_COUNT).fill(0);
  for (const s of detailSubs.value) {
    // Chỉ tính sub có giá trị thực (bỏ chờ xử lý + đã huỷ).
    if (s.status === 'pending' || s.status === 'cancelled') continue;
    const idx = MONTHS_COUNT - 1 - dayjs().diff(dayjs(s.startedAt), 'month');
    if (idx >= 0 && idx < MONTHS_COUNT) buckets[idx] += Number(s.priceVnd);
  }
  return [{ name: 'Giá trị đăng ký', data: buckets }];
});

const chartOptions = computed(() => ({
  chart: {
    type: 'bar' as const,
    toolbar: { show: false },
    zoom: { enabled: false },
    fontFamily: 'inherit',
  },
  colors: ['#2a78d6'],
  dataLabels: { enabled: false },
  plotOptions: { bar: { borderRadius: 4, columnWidth: '45%' } },
  xaxis: {
    categories: chartCategories.value,
    axisBorder: { show: false },
    axisTicks: { show: false },
    labels: { style: { colors: '#8298b8', fontSize: '12px' } },
  },
  yaxis: {
    labels: {
      formatter: (v: number) => formatRevenue(v),
      style: { colors: '#8298b8', fontSize: '12px' },
    },
  },
  grid: {
    borderColor: '#e8f1fc',
    strokeDashArray: 4,
    xaxis: { lines: { show: false } },
  },
  tooltip: { y: { formatter: (v: number) => formatRevenue(v) } },
}));

// ============================================================================
// Chi tiết — bảng: lọc trạng thái + phân trang (client-side)
// ============================================================================
type StatusFilter = 'all' | SubscriptionStatus;
const statusFilter = ref<StatusFilter>('all');
const STATUS_TABS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'active', label: 'Đang chạy' },
  { value: 'expired', label: 'Hết hạn' },
  { value: 'cancelled', label: 'Đã huỷ' },
  { value: 'pending', label: 'Chờ xử lý' },
];

const PAGE_SIZE = 10;
const detailPage = ref(1);

const filteredSubs = computed(() =>
  statusFilter.value === 'all'
    ? detailSubs.value
    : detailSubs.value.filter((s) => s.status === statusFilter.value),
);

const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredSubs.value.length / PAGE_SIZE)),
);

const pagedSubs = computed(() =>
  filteredSubs.value.slice((detailPage.value - 1) * PAGE_SIZE, detailPage.value * PAGE_SIZE),
);

function resetDetailState() {
  statusFilter.value = 'all';
  detailPage.value = 1;
}

watch(statusFilter, () => {
  detailPage.value = 1;
});

function goPage(p: number) {
  if (p < 1 || p > totalPages.value || p === detailPage.value) return;
  detailPage.value = p;
}

// ============================================================================
// Helpers hiển thị
// ============================================================================
const STATUS_META: Record<SubscriptionStatus, { label: string; cls: string }> = {
  active: { label: 'Đang chạy', cls: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]' },
  expired: { label: 'Hết hạn', cls: 'border-gray-200 bg-gray-100 text-gray-500' },
  cancelled: { label: 'Đã huỷ', cls: 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]' },
  pending: { label: 'Chờ xử lý', cls: 'border-[#fde68a] bg-[#fffbeb] text-[#b45309]' },
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/** Số ngày còn lại của sub đang chạy (ceil, tối thiểu 0). */
function daysLeft(row: SubscriptionHistoryItem): number | null {
  if (row.status !== 'active') return null;
  const ms = new Date(row.expiresAt).getTime() - Date.now();
  if (ms <= 0) return null;
  return Math.ceil(ms / 86_400_000);
}

function priceText(row: SubscriptionHistoryItem): string {
  const n = Number(row.priceVnd);
  if (n === 0) return 'Miễn phí';
  return `${n.toLocaleString('vi-VN')} ₫`;
}

const planPriceText = (p: Plan): string => {
  const n = Number(p.priceVnd);
  if (n === 0) return 'Miễn phí';
  return `${n.toLocaleString('vi-VN')} ₫`;
};

/** ISO → value cho <input type="datetime-local"> (giờ local). */
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** UUID rút gọn cho cột người dùng (BE chưa join tên user vào list). */
const shortUserId = (id: string): string => `${id.slice(0, 8)}…`;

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

// ============================================================================
// Actions — Gia hạn / Huỷ / Auto-renew (PATCH /subscriptions/:id)
// ============================================================================
const renewTarget = ref<SubscriptionHistoryItem | null>(null);
const renewValue = ref('');
/** Floor cho picker — không cho chọn ngày hết hạn mới trong quá khứ. */
const renewMin = ref('');
const renewing = ref(false);

function openRenew(row: SubscriptionHistoryItem) {
  renewTarget.value = row;
  renewMin.value = toLocalInput(new Date().toISOString());
  // Quy tắc "gia hạn = +1 chu kỳ gói", mốc tính theo TRẠNG THÁI (không phải
  // theo ngày — sub huỷ sớm vẫn còn expiresAt tương lai nhưng quyền đã chết):
  //  - status='active'      : expiresAt + durationDays (kéo dài từ mốc hiện có)
  //  - huỷ/hết hạn/pending  : bây giờ + durationDays (bắt đầu lại từ đầu)
  const base = row.status === 'active' ? dayjs(row.expiresAt) : dayjs();
  renewValue.value = toLocalInput(
    base.add(row.planDurationDays, 'day').toISOString(),
  );
}

function cancelRenew() {
  if (renewing.value) return;
  renewTarget.value = null;
}

async function confirmRenew() {
  if (!renewTarget.value || renewing.value) return;
  if (!renewValue.value) return toast.error('Chọn ngày hết hạn mới');
  const newExpiry = new Date(renewValue.value);
  if (Number.isNaN(newExpiry.getTime())) {
    return toast.error('Ngày hết hạn không hợp lệ');
  }
  if (newExpiry.getTime() <= Date.now()) {
    return toast.error('Ngày hết hạn mới phải sau thời điểm hiện tại');
  }
  renewing.value = true;
  try {
    // Sub đang bị huỷ/hết hạn → gia hạn phải KÍCH HOẠT LẠI (status='active'),
    // nếu chỉ PATCH expiresAt thì row vẫn ở trạng thái cũ, user vẫn mất quyền.
    const willReactivate = renewTarget.value.status !== 'active';
    await subscriptionApi.update(renewTarget.value.id, {
      expiresAt: newExpiry.toISOString(),
      ...(willReactivate ? { status: 'active' as const } : {}),
    });
    toast.success(
      willReactivate
        ? `Đã kích hoạt lại gói "${renewTarget.value.planName}" đến ${formatDate(newExpiry.toISOString())}`
        : `Đã gia hạn gói "${renewTarget.value.planName}"`,
    );
    renewTarget.value = null;
    await fetchDetail();
  } catch (e: any) {
    const raw = String(e?.response?.data?.message ?? e?.message ?? '');
    // BE 23505: user đang có sub 'active' khác (uniq_one_active_sub_per_user)
    if (raw.includes('uniq_one_active_sub_per_user') || raw.includes('23505')) {
      toast.error(
        'User này đang có subscription đang chạy khác — huỷ gói đó trước khi kích hoạt lại gói này',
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

async function confirmCancel() {
  if (!cancelTarget.value || cancelling.value) return;
  cancelling.value = true;
  try {
    await subscriptionApi.update(cancelTarget.value.id, { status: 'cancelled' });
    toast.success(`Đã huỷ gói "${cancelTarget.value.planName}"`);
    cancelTarget.value = null;
    await fetchDetail();
  } catch (e: any) {
    toast.error('Lỗi: ' + (e?.response?.data?.message ?? e.message));
  } finally {
    cancelling.value = false;
  }
}

const togglingId = ref<string | null>(null);

async function toggleAutoRenew(row: SubscriptionHistoryItem) {
  if (togglingId.value) return;
  togglingId.value = row.id;
  try {
    const updated = await subscriptionApi.update(row.id, { autoRenew: !row.autoRenew });
    row.autoRenew = updated.autoRenew;
    toast.success(`Đã ${row.autoRenew ? 'bật' : 'tắt'} tự động gia hạn`);
  } catch (e: any) {
    toast.error('Lỗi: ' + (e?.response?.data?.message ?? e.message));
  } finally {
    togglingId.value = null;
  }
}

// ============================================================================
// Decorative panels — giống trang Plans (ôm vùng dưới hero)
// ============================================================================
const DECOR_LEFT = [
  'left-0 top-[140px] w-[92px] h-[170px] rounded-r-[22px] [animation-delay:-1.2s]',
  'left-0 top-[164px] w-[150px] h-[150px] rounded-r-[22px] opacity-[0.82] [animation-delay:-2.6s]',
  'left-0 top-[188px] w-[210px] h-[130px] rounded-r-[22px] opacity-[0.65] [animation-delay:-4s]',
] as const;

const DECOR_RIGHT = [
  'right-0 top-[140px] w-[92px] h-[170px] rounded-l-[22px] [animation-delay:-1.9s]',
  'right-0 top-[164px] w-[150px] h-[150px] rounded-l-[22px] opacity-[0.82] [animation-delay:-3.3s]',
  'right-0 top-[188px] w-[210px] h-[130px] rounded-l-[22px] opacity-[0.65] [animation-delay:-4.7s]',
] as const;

// Deep-link từ dashboard: /admin/subscriptions?plan=<id> | ?user=<id>
// → tự chọn thực thể tương ứng và mở chi tiết (KPI + chart + bảng).
onMounted(async () => {
  await fetchPlans();
  const planId = route.query.plan as string | undefined;
  const userId = route.query.user as string | undefined;

  if (planId) {
    const plan = plans.value.find((x) => x.id === planId);
    if (plan) {
      mode.value = 'plan';
      await nextTick(); // cho watch(mode) reset xong rồi mới chọn
      selectPlan(plan);
      return;
    }
  }

  if (userId) {
    try {
      const u = await adminUserApi.getById(userId);
      mode.value = 'user';
      await nextTick();
      selectUser({
        id: u.id,
        fullName: u.fullName ?? null,
        avatarUrl: u.avatarUrl ?? null,
        role: u.role,
        email: u.email,
      });
      return;
    } catch {
      // user không tồn tại / lỗi → rơi về picker bình thường
    }
  }

  if (mode.value === 'user') void fetchUserPage();
});
</script>

<template>
  <div class="font-poppins min-h-screen bg-gray-50 px-4 py-6 sm:px-6 sm:py-8">
    <div class="mx-auto max-w-6xl">

      <!-- ===== SECTION CHÍNH: hero gradient + content trắng ===== -->
      <section
        class="anim-fade-up relative overflow-hidden rounded-[20px] bg-white shadow-[0_10px_40px_rgba(30,60,100,0.10)]"
      >
        <!-- ===== HERO ===== -->
        <div
          class="relative overflow-hidden bg-[linear-gradient(180deg,#0758c8_0%,#1768d2_55%,#4b83cf_100%)] px-5 pt-8 pb-24 sm:px-8 sm:pt-10"
        >
          <div class="pointer-events-none absolute inset-0 z-[1] hidden overflow-hidden md:block">
            <div
              v-for="(cls, i) in DECOR_LEFT"
              :key="`l-${i}`"
              class="anim-float absolute bg-white/20 border border-white/[0.08] backdrop-blur-[1px]"
              :class="cls"
            ></div>

            <div
              v-for="(cls, i) in DECOR_RIGHT"
              :key="`r-${i}`"
              class="anim-float absolute bg-white/20 border border-white/[0.08] backdrop-blur-[1px]"
              :class="cls"
            ></div>
          </div>

          <div class="relative z-[5]">
            <span
              class="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-[2px]"
            >
              <Sparkles class="h-3 w-3" />
              Subscription Management
            </span>

            <h1 class="mt-3 text-[26px] font-semibold leading-[1.15] tracking-[-1px] text-white sm:text-[32px]">
              Subscription
            </h1>

            <p class="mt-2 max-w-[560px] text-[13.5px] leading-[1.6] text-white/85">
              Chọn theo gói hoặc theo người dùng để xem subscription, thống kê và
              biểu đồ — gia hạn, huỷ gói, bật/tắt tự động gia hạn ngay tại đó.
            </p>

            <!-- Bước 1: chọn chiều xem -->
            <div
              class="mt-7 flex h-[54px] w-fit items-center gap-1 rounded-2xl bg-white p-[5px] shadow-[0_5px_20px_rgba(0,0,0,0.08)]"
            >
              <button
                v-for="m in MODE_TABS"
                :key="m.value"
                type="button"
                class="h-[44px] cursor-pointer rounded-xl px-6 text-sm font-medium transition-[background,color,box-shadow] duration-200 active:scale-[0.97]"
                :class="
                  mode === m.value
                    ? 'bg-[#075bc9] text-white shadow-[0_3px_10px_rgba(7,90,201,0.25)]'
                    : 'bg-transparent text-[#17243a] hover:text-[#075bc9]'
                "
                @click="mode = m.value"
              >
                {{ m.label }}
              </button>
            </div>
          </div>
        </div>

        <!-- ===== CONTENT ===== -->
        <div class="relative z-[5] -mt-16 px-5 pb-8 sm:px-8">

          <!-- ========== BƯỚC 2: PICKER ========== -->
          <div
            v-if="!hasSelection"
            class="rounded-2xl border border-[#e8f1fc] bg-white p-5 shadow-[0_8px_24px_rgba(30,60,100,0.10)] sm:p-6"
          >
            <!-- Picker theo gói -->
            <template v-if="mode === 'plan'">
              <p class="text-[15px] font-semibold text-[#17243a]">
                Chọn một gói để xem subscription
              </p>
              <p class="mt-0.5 text-[13px] text-[#8298b8]">
                Nhập tên hoặc mã gói, hoặc chọn từ gợi ý bên dưới
              </p>

              <div class="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div class="relative min-w-0 flex-1">
                  <Search
                    class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8298b8]"
                  />
                  <input
                    v-model="planQuery"
                    type="text"
                    placeholder="Tìm gói theo tên hoặc mã..."
                    class="h-[46px] w-full rounded-2xl border border-gray-200 bg-white pl-11 pr-4 text-sm text-[#17243a] outline-none transition placeholder:text-[#9fb2cc] focus:border-[#0d6ee8] focus:ring-2 focus:ring-[#dbeafe]"
                  />
                </div>
                <select
                  v-model="planStatusFilter"
                  class="h-[46px] w-full shrink-0 cursor-pointer rounded-2xl border border-gray-200 bg-white px-4 text-sm text-[#17243a] outline-none transition sm:w-auto"
                  title="Lọc theo trạng thái gói"
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="active">Đang bán</option>
                  <option value="hidden">Đã ẩn</option>
                </select>
              </div>

              <p class="mt-4 text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">
                {{ planLabel }}
              </p>

              <!-- Danh sách gói — phân trang client-side -->
              <div class="mt-2.5 max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
                <button
                  v-for="(p, i) in pagedPlans"
                  :key="p.id"
                  type="button"
                  class="flex w-full items-center gap-3.5 rounded-xl border border-[#e8f1fc] bg-white p-3.5 text-left transition-all duration-200 hover:-translate-y-px hover:border-[#BFDBFE] hover:bg-[#f8fbff] hover:shadow-[0_6px_16px_rgba(30,60,100,0.10)]"
                  @click="selectPlan(p)"
                >
                  <span
                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] text-[#075bc9] shadow-[0_3px_8px_rgba(23,104,204,0.10)]"
                    :style="{ animationDelay: `${i * 60}ms` }"
                  >
                    <Package class="h-5 w-5" />
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-center gap-2">
                      <span class="truncate text-[15px] font-semibold text-[#17243a]">{{ p.name }}</span>
                      <span
                        class="shrink-0 rounded border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#2563EB]"
                      >
                        {{ p.code }}
                      </span>
                      <span
                        v-if="p.isActive === false"
                        class="shrink-0 rounded-full border border-gray-200 bg-gray-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-gray-500"
                      >
                        Đã ẩn
                      </span>
                    </span>
                    <span class="mt-0.5 block text-xs text-[#8298b8]">
                      {{ planPriceText(p) }} · {{ p.durationDays }} ngày
                    </span>
                  </span>
                  <ChevronRightIcon class="h-4 w-4 shrink-0 text-[#9fb2cc]" />
                </button>

                <p
                  v-if="filteredPlans.length === 0"
                  class="py-8 text-center text-sm text-[#8298b8]"
                >
                  Không có gói nào phù hợp "{{ planQuery }}"
                </p>
              </div>

              <!-- Phân trang gói -->
              <div
                class="mt-3 flex items-center justify-between border-t border-[#e8f1fc] pt-3"
              >
                <p class="text-[13px] text-[#8298b8]">
                  Hiển thị
                  <span class="font-semibold text-[#263a5b]">{{ planRange.start }}–{{ planRange.end }}</span>
                  trong
                  <span class="font-semibold text-[#263a5b]">{{ filteredPlans.length }}</span>
                </p>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    :disabled="planPage <= 1"
                    class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9fb2cc] transition hover:text-[#3d5578] disabled:cursor-not-allowed disabled:opacity-40"
                    title="Trang trước"
                    aria-label="Trang trước"
                    @click="planPage -= 1"
                  >
                    <ChevronLeft class="h-4 w-4" />
                  </button>
                  <template v-for="(it, idx) in planPageItems" :key="`pp-${idx}`">
                    <span
                      v-if="it === 'dots'"
                      class="inline-flex h-8 min-w-8 items-center justify-center text-sm text-[#9fb2cc]"
                    >
                      …
                    </span>
                    <button
                      v-else
                      type="button"
                      class="inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1 text-sm font-medium transition-colors"
                      :class="it === planPage ? 'text-[#075bc9]' : 'text-[#536a8d] hover:bg-gray-50'"
                      @click="planPage = it"
                    >
                      {{ it }}
                    </button>
                  </template>
                  <button
                    type="button"
                    :disabled="planPage >= planTotalPages"
                    class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9fb2cc] transition hover:text-[#3d5578] disabled:cursor-not-allowed disabled:opacity-40"
                    title="Trang sau"
                    aria-label="Trang sau"
                    @click="planPage += 1"
                  >
                    <ChevronRight class="h-4 w-4" />
                  </button>
                </div>
              </div>
            </template>

            <!-- Picker theo người dùng — danh sách INLINE (không dùng dropdown
                 trồi lên nên không bao giờ bị overflow-hidden của section cắt) -->
            <template v-else>
              <p class="text-[15px] font-semibold text-[#17243a]">
                Chọn một người dùng để xem subscription
              </p>
              <p class="mt-0.5 text-[13px] text-[#8298b8]">
                Nhập ít nhất 2 ký tự để tìm theo tên hoặc email — hoặc chọn từ
                gợi ý bên dưới
              </p>

              <div class="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div class="relative min-w-0 flex-1">
                  <Search
                    class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8298b8]"
                  />
                  <Loader2
                    v-if="pickerLoading"
                    class="absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-[#8298b8]"
                  />
                  <input
                    v-model="userQuery"
                    type="text"
                    placeholder="Tìm người dùng theo tên hoặc email..."
                    class="h-[46px] w-full rounded-2xl border border-gray-200 bg-white pl-11 pr-4 text-sm text-[#17243a] outline-none transition placeholder:text-[#9fb2cc] focus:border-[#0d6ee8] focus:ring-2 focus:ring-[#dbeafe]"
                    @input="onUserQueryInput"
                  />
                </div>
                <select
                  v-model="userRoleFilter"
                  class="h-[46px] w-full shrink-0 cursor-pointer rounded-2xl border border-gray-200 bg-white px-4 text-sm text-[#17243a] outline-none transition sm:w-auto"
                  title="Lọc theo vai trò"
                >
                  <option value="all">Mọi vai trò</option>
                  <option value="candidate">Candidate</option>
                  <option value="employer">Employer</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <p class="mt-4 text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">
                {{ pickerLabel }}
              </p>

              <div class="mt-2.5 max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
                <button
                  v-for="u in pickerUsers"
                  :key="u.id"
                  type="button"
                  class="flex w-full items-center gap-3.5 rounded-xl border border-[#e8f1fc] bg-white p-3.5 text-left transition-all duration-200 hover:-translate-y-px hover:border-[#BFDBFE] hover:bg-[#f8fbff] hover:shadow-[0_6px_16px_rgba(30,60,100,0.10)]"
                  @click="selectUser(u)"
                >
                  <img
                    v-if="u.avatarUrl"
                    :src="u.avatarUrl"
                    :alt="u.fullName ?? 'user'"
                    class="h-10 w-10 shrink-0 rounded-full object-cover"
                  />
                  <div
                    v-else
                    class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] text-[15px] font-bold text-[#075bc9]"
                  >
                    {{ (u.fullName ?? 'U').slice(0, 1).toUpperCase() }}
                  </div>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-center gap-2">
                      <span class="truncate text-[15px] font-semibold text-[#17243a]">
                        {{ u.fullName ?? 'Không tên' }}
                      </span>
                      <span
                        class="shrink-0 rounded-full border border-[#e2e8f0] bg-gray-50 px-2 py-0.5 text-[10px] font-semibold capitalize text-[#536a8d]"
                      >
                        {{ u.role }}
                      </span>
                    </span>
                    <span class="mt-0.5 block truncate text-xs text-[#8298b8]">{{ u.email }}</span>
                  </span>
                  <ChevronRightIcon class="h-4 w-4 shrink-0 text-[#9fb2cc]" />
                </button>

                <p
                  v-if="pickerUsers.length === 0"
                  class="py-8 text-center text-sm text-[#8298b8]"
                >
                  {{ pickerLoading ? 'Đang tải...' : 'Không có người dùng nào khớp bộ lọc' }}
                </p>
              </div>

              <!-- Phân trang user (server-side) -->
              <div
                class="mt-3 flex items-center justify-between border-t border-[#e8f1fc] pt-3"
              >
                <p class="text-[13px] text-[#8298b8]">
                  Hiển thị
                  <span class="font-semibold text-[#263a5b]">{{ userRange.start }}–{{ userRange.end }}</span>
                  trong
                  <span class="font-semibold text-[#263a5b]">{{ userTotal }}</span>
                </p>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    :disabled="userPage <= 1"
                    class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9fb2cc] transition hover:text-[#3d5578] disabled:cursor-not-allowed disabled:opacity-40"
                    title="Trang trước"
                    aria-label="Trang trước"
                    @click="goUserPage(userPage - 1)"
                  >
                    <ChevronLeft class="h-4 w-4" />
                  </button>
                  <template v-for="(it, idx) in userPageItems" :key="`up-${idx}`">
                    <span
                      v-if="it === 'dots'"
                      class="inline-flex h-8 min-w-8 items-center justify-center text-sm text-[#9fb2cc]"
                    >
                      …
                    </span>
                    <button
                      v-else
                      type="button"
                      class="inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1 text-sm font-medium transition-colors"
                      :class="it === userPage ? 'text-[#075bc9]' : 'text-[#536a8d] hover:bg-gray-50'"
                      @click="goUserPage(it)"
                    >
                      {{ it }}
                    </button>
                  </template>
                  <button
                    type="button"
                    :disabled="userPage >= userTotalPages"
                    class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9fb2cc] transition hover:text-[#3d5578] disabled:cursor-not-allowed disabled:opacity-40"
                    title="Trang sau"
                    aria-label="Trang sau"
                    @click="goUserPage(userPage + 1)"
                  >
                    <ChevronRight class="h-4 w-4" />
                  </button>
                </div>
              </div>
            </template>
          </div>

          <!-- ========== BƯỚC 3: CHI TIẾT ========== -->
          <template v-else>
            <!-- Header thực thể đã chọn -->
            <div
              class="flex flex-col gap-4 rounded-2xl border border-[#e8f1fc] bg-white p-5 shadow-[0_8px_24px_rgba(30,60,100,0.10)] sm:flex-row sm:items-center"
            >
              <!-- Theo gói -->
              <template v-if="selectedPlan">
                <div
                  class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] text-[#075bc9] shadow-[0_3px_8px_rgba(23,104,204,0.10)]"
                >
                  <Package class="h-6 w-6" />
                </div>
                <div class="min-w-0">
                  <p class="flex items-center gap-2 text-[17px] font-bold text-[#17243a]">
                    <span class="truncate">{{ selectedPlan.name }}</span>
                    <span
                      class="shrink-0 rounded border border-[#BFDBFE] bg-[#EFF6FF] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#2563EB]"
                    >
                      {{ selectedPlan.code }}
                    </span>
                  </p>
                  <p class="mt-0.5 text-[13px] text-[#8298b8]">
                    {{ planPriceText(selectedPlan) }} · {{ selectedPlan.durationDays }} ngày
                  </p>
                </div>
              </template>

              <!-- Theo user -->
              <template v-else-if="selectedUser">
                <img
                  v-if="selectedUser.avatarUrl"
                  :src="selectedUser.avatarUrl"
                  :alt="selectedUser.fullName ?? 'user'"
                  class="h-12 w-12 shrink-0 rounded-full object-cover"
                />
                <div
                  v-else
                  class="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] text-lg font-bold text-[#075bc9]"
                >
                  {{ (selectedUser.fullName ?? 'U').slice(0, 1).toUpperCase() }}
                </div>
                <div class="min-w-0">
                  <p class="truncate text-[17px] font-bold text-[#17243a]">
                    {{ selectedUser.fullName ?? 'Không tên' }}
                  </p>
                  <p class="mt-0.5 text-[13px] capitalize text-[#8298b8]">
                    {{ selectedUser.role }}
                  </p>
                </div>
              </template>

              <button
                type="button"
                class="inline-flex h-[42px] shrink-0 items-center gap-2 self-start rounded-xl border-[1.5px] border-[#BFDBFE] bg-white px-4 text-[13px] font-semibold text-[#075bc9] transition hover:bg-[#f5f9ff] sm:ml-auto sm:self-auto"
                @click="clearSelection"
              >
                <ArrowLeft class="h-4 w-4" />
                Đổi lựa chọn
              </button>
            </div>

            <!-- Loading chi tiết -->
            <div v-if="detailLoading" class="mt-5 space-y-4">
              <div class="h-[84px] animate-pulse rounded-2xl bg-slate-100" />
              <div class="h-[280px] animate-pulse rounded-2xl bg-slate-100" />
              <div class="h-[300px] animate-pulse rounded-2xl bg-slate-100" />
            </div>

            <template v-else>
              <!-- KPI theo trạng thái -->
              <div class="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                <div
                  v-for="tile in KPI_TILES"
                  :key="tile.label"
                  class="rounded-2xl border border-[#e8f1fc] bg-white px-4 py-3.5 shadow-[0_4px_14px_rgba(30,60,100,0.06)]"
                >
                  <p class="flex items-center gap-2">
                    <span class="h-2 w-2 shrink-0 rounded-full" :class="tile.dot" />
                    <span class="text-[24px] font-bold leading-none tabular-nums text-[#17243a]">
                      {{ tile.value }}
                    </span>
                  </p>
                  <p class="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8298b8]">
                    {{ tile.label }}
                  </p>
                </div>
              </div>

              <!-- Biểu đồ: giá trị đăng ký theo tháng -->
              <div
                v-if="detailSubs.length"
                class="mt-5 rounded-2xl border border-[#e8f1fc] bg-white p-5 shadow-[0_8px_24px_rgba(30,60,100,0.10)]"
              >
                <p class="text-[15px] font-semibold text-[#17243a]">
                  Giá trị đăng ký theo tháng
                </p>
                <p class="mt-0.5 text-xs text-[#8298b8]">
                  6 tháng gần nhất · tính trên subscription đang chạy và đã hết hạn
                  (bỏ đã huỷ / chờ xử lý)
                </p>
                <div class="mt-3">
                  <apexchart
                    type="bar"
                    height="240"
                    :options="chartOptions"
                    :series="chartSeries"
                  />
                </div>
              </div>

              <!-- Bảng subscription của thực thể -->
              <div
                class="mt-5 overflow-hidden rounded-2xl border border-[#e8f1fc] bg-white shadow-[0_8px_24px_rgba(30,60,100,0.10)]"
              >
                <!-- Tabs trạng thái (client-side) -->
                <div class="border-b border-[#e8f1fc] p-4">
                  <div
                    class="flex h-[46px] w-fit max-w-full items-center gap-1 overflow-x-auto rounded-2xl bg-[#f8fbff] p-[5px]"
                  >
                    <button
                      v-for="opt in STATUS_TABS"
                      :key="opt.value"
                      type="button"
                      class="h-full shrink-0 cursor-pointer rounded-xl px-3.5 text-[13px] font-medium transition-[background,color,box-shadow] duration-200 active:scale-[0.97]"
                      :class="
                        statusFilter === opt.value
                          ? 'bg-[#075bc9] text-white shadow-[0_3px_10px_rgba(7,90,201,0.25)]'
                          : 'bg-transparent text-[#3d5578] hover:text-[#075bc9]'
                      "
                      @click="statusFilter = opt.value"
                    >
                      {{ opt.label }}
                    </button>
                  </div>
                </div>

                <!-- Empty khi thực thể chưa có sub / filter rỗng -->
                <div v-if="filteredSubs.length === 0" class="py-14 text-center">
                  <div
                    class="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#eff6ff] shadow-[0_3px_8px_rgba(23,104,204,0.10)]"
                  >
                    <Package class="h-6 w-6 text-[#075bc9]" />
                  </div>
                  <p class="font-semibold text-[#17243a]">
                    {{ detailSubs.length === 0 ? 'Chưa có subscription nào' : 'Không có subscription nào ở trạng thái này' }}
                  </p>
                  <p class="mt-1 text-sm text-[#8298b8]">
                    {{ detailSubs.length === 0 ? 'Thực thể này chưa tham gia gói dịch vụ' : 'Thử chuyển tab trạng thái khác' }}
                  </p>
                </div>

                <template v-else>
                  <div class="overflow-x-auto">
                    <table class="w-full min-w-[860px] text-sm">
                      <thead>
                        <tr class="border-b border-[#e8f1fc] bg-[#f8fbff]">
                          <th class="px-4 py-3.5 text-left text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">
                            {{ mode === 'plan' ? 'Người dùng' : 'Gói' }}
                          </th>
                          <th class="px-4 py-3.5 text-left text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">Bắt đầu</th>
                          <th class="px-4 py-3.5 text-left text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">Hết hạn</th>
                          <th class="px-4 py-3.5 text-left text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">Giá</th>
                          <th class="px-4 py-3.5 text-left text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">Trạng thái</th>
                          <th class="px-4 py-3.5 text-left text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">Auto-renew</th>
                          <th class="px-4 py-3.5 text-right text-[11px] font-bold uppercase tracking-widest text-[#8298b8]">Hành động</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr
                          v-for="row in pagedSubs"
                          :key="row.id"
                          class="border-b border-[#eef4fc] transition-colors last:border-0 hover:bg-[#f8fbff]"
                        >
                          <!-- Cột thay đổi theo chiều xem: plan mode → user (avatar + tên + email), user mode → gói -->
                          <td class="px-4 py-3.5">
                            <template v-if="mode === 'plan'">
                              <div class="flex items-center gap-2.5">
                                <img
                                  v-if="row.userAvatarUrl"
                                  :src="row.userAvatarUrl"
                                  :alt="row.userFullName ?? 'user'"
                                  class="h-8 w-8 shrink-0 rounded-full object-cover"
                                />
                                <div
                                  v-else
                                  class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] text-[11px] font-bold text-[#075bc9]"
                                >
                                  {{ (row.userFullName ?? row.userId).slice(0, 1).toUpperCase() }}
                                </div>
                                <div class="min-w-0">
                                  <p class="truncate text-[13px] font-semibold text-[#17243a]">
                                    {{ row.userFullName ?? 'Không tên' }}
                                  </p>
                                  <p class="truncate text-[11px] text-[#8298b8]">
                                    {{ row.userEmail ?? shortUserId(row.userId) }}
                                  </p>
                                </div>
                              </div>
                            </template>
                            <template v-else>
                              <div class="flex items-center gap-2.5">
                                <span class="h-2 w-2 shrink-0 rounded-full bg-[#075bc9]" />
                                <div class="min-w-0">
                                  <p class="truncate font-semibold text-[#17243a]">{{ row.planName }}</p>
                                  <p class="text-[11px] font-medium uppercase tracking-wider text-[#8298b8]">
                                    {{ row.planCode }} · {{ row.planDurationDays }} ngày
                                  </p>
                                </div>
                              </div>
                            </template>
                          </td>

                          <td class="whitespace-nowrap px-4 py-3.5 text-[#3d5578]">
                            {{ formatDate(row.startedAt) }}
                          </td>

                          <td class="whitespace-nowrap px-4 py-3.5">
                            <p class="text-[#3d5578]">{{ formatDate(row.expiresAt) }}</p>
                            <p
                              v-if="daysLeft(row) !== null"
                              class="mt-0.5 text-[11px] font-medium"
                              :class="(daysLeft(row) ?? 0) <= 7 ? 'text-[#b45309]' : 'text-[#8298b8]'"
                            >
                              còn {{ daysLeft(row) }} ngày
                            </p>
                          </td>

                          <td class="whitespace-nowrap px-4 py-3.5 font-semibold text-[#263a5b]">
                            {{ priceText(row) }}
                          </td>

                          <td class="px-4 py-3.5">
                            <span
                              class="inline-flex shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                              :class="STATUS_META[row.status].cls"
                            >
                              {{ STATUS_META[row.status].label }}
                            </span>
                          </td>

                          <td class="px-4 py-3.5">
                            <button
                              type="button"
                              class="relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors disabled:opacity-50"
                              :class="row.autoRenew ? 'bg-[#075bc9]' : 'bg-gray-200'"
                              :disabled="togglingId === row.id"
                              :title="row.autoRenew ? 'Tắt tự động gia hạn' : 'Bật tự động gia hạn'"
                              @click="toggleAutoRenew(row)"
                            >
                              <span
                                class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform"
                                :class="row.autoRenew ? 'translate-x-4' : 'translate-x-0'"
                              />
                            </button>
                          </td>

                          <td class="px-4 py-3.5">
                            <div class="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 text-xs font-semibold text-[#075bc9] transition hover:bg-[#e0f2fe]"
                                title="Gia hạn — chọn ngày hết hạn mới"
                                @click="openRenew(row)"
                              >
                                <CalendarClock class="h-3.5 w-3.5" />
                                Gia hạn
                              </button>

                              <button
                                v-if="row.status === 'active' || row.status === 'pending'"
                                type="button"
                                class="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#fecaca] bg-white px-2.5 text-xs font-semibold text-[#b91c1c] transition hover:bg-[#fef2f2]"
                                title="Huỷ gói này"
                                @click="askCancel(row)"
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

                  <!-- Phân trang client-side -->
                  <div
                    class="flex items-center justify-between gap-3 border-t border-[#e8f1fc] px-4 py-3"
                  >
                    <p class="text-[13px] text-[#8298b8]">
                      Hiển thị
                      <span class="font-semibold text-[#263a5b]">{{ detailRange.start }}–{{ detailRange.end }}</span>
                      trong
                      <span class="font-semibold text-[#263a5b]">{{ filteredSubs.length }}</span>
                    </p>
                    <div class="flex items-center gap-1">
                      <button
                        type="button"
                        :disabled="detailPage <= 1"
                        class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9fb2cc] transition hover:text-[#3d5578] disabled:cursor-not-allowed disabled:opacity-40"
                        title="Trang trước"
                        aria-label="Trang trước"
                        @click="goPage(detailPage - 1)"
                      >
                        <ChevronLeft class="h-4 w-4" />
                      </button>
                      <template v-for="(it, idx) in detailPageItems" :key="`dp-${idx}`">
                        <span
                          v-if="it === 'dots'"
                          class="inline-flex h-8 min-w-8 items-center justify-center text-sm text-[#9fb2cc]"
                        >
                          …
                        </span>
                        <button
                          v-else
                          type="button"
                          class="inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-1 text-sm font-medium transition-colors"
                          :class="it === detailPage ? 'text-[#075bc9]' : 'text-[#536a8d] hover:bg-gray-50'"
                          @click="goPage(it)"
                        >
                          {{ it }}
                        </button>
                      </template>
                      <button
                        type="button"
                        :disabled="detailPage >= totalPages"
                        class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#9fb2cc] transition hover:text-[#3d5578] disabled:cursor-not-allowed disabled:opacity-40"
                        title="Trang sau"
                        aria-label="Trang sau"
                        @click="goPage(detailPage + 1)"
                      >
                        <ChevronRight class="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </template>
              </div>
            </template>
          </template>
        </div>
      </section>

    </div>

    <!-- ===== MODAL GIA HẠN ===== -->
    <Transition name="modal-fade">
      <div
        v-if="renewTarget"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        @click.self="cancelRenew"
      >
        <div
          class="anim-fade-up w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          role="dialog"
          aria-modal="true"
        >
          <div class="mb-4 flex items-center gap-3">
            <div
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] shadow-[0_3px_8px_rgba(23,104,204,0.12)]"
            >
              <CalendarClock class="h-5 w-5 text-[#075bc9]" />
            </div>
            <div class="min-w-0">
              <h3 class="text-[17px] font-bold leading-snug text-[#17243a]">
                {{ renewTarget.status !== 'active' ? 'Gia hạn & kích hoạt lại' : 'Gia hạn subscription' }}
              </h3>
              <p class="mt-0.5 text-xs text-[#8298b8]">
                Chọn ngày hết hạn mới cho gói này
              </p>
            </div>
          </div>

          <!-- Sub bị huỷ/hết hạn → lưu gia hạn sẽ kích hoạt lại -->
          <div
            v-if="renewTarget.status !== 'active'"
            class="mb-4 rounded-xl border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13px] leading-relaxed text-[#1d4ed8]"
          >
            Gói đang ở trạng thái
            <strong class="font-semibold">{{ STATUS_META[renewTarget.status].label }}</strong>
            — bấm "Lưu gia hạn" sẽ <strong class="font-semibold">kích hoạt lại</strong>
            (chuyển sang Đang chạy) với ngày hết hạn mới.
          </div>

          <div
            class="mb-4 flex items-center gap-3 rounded-xl border border-[#e8f1fc] bg-[#f8fbff] px-4 py-3"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold text-[#17243a]">
                {{ renewTarget.planName }}
              </p>
              <p class="truncate text-xs text-[#8298b8]">
                {{ renewTarget.userFullName ?? renewTarget.userEmail ?? shortUserId(renewTarget.userId) }}
                · hết hạn {{ formatDate(renewTarget.expiresAt) }}
              </p>
            </div>
          </div>

          <label class="mb-1.5 block text-sm font-medium text-gray-700">
            Hết hạn mới
          </label>
          <input
            v-model="renewValue"
            type="datetime-local"
            :min="renewMin"
            class="mb-6 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm text-[#17243a] outline-none transition focus:border-[#0d6ee8] focus:ring-2 focus:ring-[#dbeafe]"
          />

          <div class="flex justify-end gap-3">
            <button
              type="button"
              class="rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-[#3d5578] transition hover:bg-slate-50"
              @click="cancelRenew"
            >
              Hủy
            </button>
            <button
              type="button"
              :disabled="renewing"
              class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-br from-[#0d6ee8] to-[#075bc9] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_4px_10px_rgba(7,91,201,0.16)] transition hover:shadow-[0_6px_14px_rgba(7,91,201,0.22)] disabled:opacity-50"
              @click="confirmRenew"
            >
              <Loader2 v-if="renewing" class="h-4 w-4 animate-spin" />
              {{ renewing ? 'Đang lưu...' : 'Lưu gia hạn' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- ===== CONFIRM HUỶ GÓI ===== -->
    <Transition name="modal-fade">
      <div
        v-if="cancelTarget"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        @click.self="closeCancel"
      >
        <div
          class="anim-fade-up w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          role="dialog"
          aria-modal="true"
        >
          <div class="mb-4 flex items-center gap-3">
            <div
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fef3c7] shadow-[0_3px_8px_rgba(202,138,4,0.15)]"
            >
              <Ban class="h-5 w-5 text-amber-500" />
            </div>
            <div class="min-w-0">
              <h3 class="text-[17px] font-bold leading-snug text-[#17243a]">
                Huỷ subscription này?
              </h3>
              <p class="mt-0.5 text-xs text-[#8298b8]">
                User sẽ mất quyền hạn gói ngay lập tức
              </p>
            </div>
          </div>

          <div
            class="mb-4 flex items-center gap-3 rounded-xl border border-[#e8f1fc] bg-[#f8fbff] px-4 py-3"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold text-[#17243a]">
                {{ cancelTarget.planName }}
              </p>
              <p class="truncate text-xs text-[#8298b8]">
                {{ cancelTarget.userFullName ?? cancelTarget.userEmail ?? shortUserId(cancelTarget.userId) }}
                · hết hạn {{ formatDate(cancelTarget.expiresAt) }}
              </p>
            </div>
          </div>

          <p class="mb-6 text-[13.5px] leading-relaxed text-[#536a8d]">
            Subscription sẽ chuyển sang trạng thái
            <strong class="font-semibold text-[#263a5b]">Đã huỷ</strong> và user
            mất quyền hạn của gói. Hành động này không hoàn tiền — thao tác hoàn
            tiền thực hiện ở trang Thanh toán.
          </p>

          <div class="flex justify-end gap-3">
            <button
              type="button"
              class="rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-[#3d5578] transition hover:bg-slate-50"
              @click="closeCancel"
            >
              Giữ nguyên
            </button>
            <button
              type="button"
              :disabled="cancelling"
              class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-br from-[#ef4444] to-[#dc2626] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_4px_10px_rgba(220,38,38,0.20)] transition hover:shadow-[0_6px_14px_rgba(220,38,38,0.28)] disabled:opacity-50"
              @click="confirmCancel"
            >
              <Loader2 v-if="cancelling" class="h-4 w-4 animate-spin" />
              {{ cancelling ? 'Đang xử lý...' : 'Huỷ gói' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* Hiệu ứng trang — keyframes + transition (phần còn lại là Tailwind utility). */
@keyframes fade-up {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-12px);
  }
}

.anim-fade-up {
  animation: fade-up 0.55s cubic-bezier(0.22, 1, 0.36, 1) backwards;
}

.anim-float {
  animation: float 8s ease-in-out infinite;
}

/* Backdrop modal — fade mượt khi mở/đóng (panel dùng anim-fade-up) */
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.18s ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .anim-fade-up,
  .anim-float {
    animation: none;
  }
}
</style>
