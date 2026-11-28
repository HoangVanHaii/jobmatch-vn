<script setup lang="ts">
/**
 * PlansView — trang quản lý Gói dịch vụ cho Admin (/admin/plans).
 *
 * Design: dùng lại đúng design system của trang bảng giá Candidate
 * (PricingComponent) — hero gradient blue #0758c8→#1768d2→#4b83cf +
 * decorative panels trôi phía dưới, font Poppins, card trắng bo góc xl,
 * nút rounded-2xl, animation fade-up — để 2 trang đồng nhất thị giác.
 *
 * Khác Candidate (vì là trang QUẢN LÝ):
 *  - Tile KPI Tổng gói / Đang hiển thị (góc phải hero).
 *  - Tabs lọc chu kỳ Tất cả / Hàng tháng / Hàng năm — cùng ngưỡng lọc
 *    durationDays (<=31 / >=365) với candidate; thêm "Tất cả" vì admin
 *    không được mất gói thời hạn lạ khỏi màn quản lý.
 *  - Chip Active/Inactive trên card vừa hiển thị vừa là nút tắt/bật gói
 *    (tắt có confirm modal theo phong cách candidate).
 *  - Số liệu người dùng + doanh thu THẬT từ BE (GET /plans?includeStats=true).
 *  - Modal tạo/sửa gói (AdminModal) + quota với toggle "Không giới hạn".
 */
import { ref, computed, onMounted, type Component } from 'vue';
import { useToastStore } from '@stores/toast';
import { planApi } from '@/services/plan.api';
import AdminModal from '@components/admin/AdminModal.vue';
import {
  Plus, RefreshCw, Search, Package, Loader2, Sparkles, TriangleAlert, Eye, EyeOff,
  Users, Wallet, Gift, Gem, Crown, Zap, Star, Rocket, Infinity as InfinityIcon,
} from 'lucide-vue-next';
import type { Plan, PlanCreatePayload } from '@/types/plan';
import { QUOTA_FIELDS, isUnlimitedQuota, UNLIMITED_SENTINEL } from '@/constants/planQuotas';

const toast = useToastStore();

// ============================================================================
// State — port nguyên từ PlansView
// ============================================================================
const plans = ref<Plan[]>([]);
const loading = ref(false);
const includeInactive = ref(false);
const searchQ = ref('');
const totalAll = ref(0);
const totalActive = computed(() => plans.value.filter(p => p.isActive !== false).length);

// ============================================================================
// Fetch
// ============================================================================
async function fetchPlans() {
  loading.value = true;
  try {
    const res = await planApi.list({
      includeInactive: includeInactive.value,
      includeStats: true, // số người dùng + doanh thu thật từ DB (admin only)
      page: 1,
      limit: 100,
    });
    plans.value = res.data;
    totalAll.value = res.pagination.total;
  } catch (e: any) {
    toast.error('Không tải được danh sách gói: ' + e.message);
  } finally {
    loading.value = false;
  }
}
onMounted(fetchPlans);

// ============================================================================
// Filter — chu kỳ (giống toggle Hàng tháng/Hàng năm của candidate) + search
// ============================================================================
type PeriodFilter = 'all' | 'monthly' | 'yearly';

const PERIOD_FILTERS: { value: PeriodFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'monthly', label: 'Hàng tháng' },
  { value: 'yearly', label: 'Hàng năm' },
];

const periodFilter = ref<PeriodFilter>('all');

/**
 * Lọc chu kỳ theo ĐÚNG ngưỡng của candidate (PricingComponent.displayPlans):
 * tháng = durationDays <= 31, năm = durationDays >= 365. Lọc FE trên mảng đã
 * fetch — không gọi lại API.
 * Khác candidate duy nhất: có tab "Tất cả" (mặc định) — gói thời hạn lạ
 * (60/90 ngày) không lọt tab nào ở candidate, nhưng admin không được mất gói
 * khỏi màn quản lý.
 */
const periodFiltered = computed(() => {
  if (periodFilter.value === 'monthly') {
    return plans.value.filter((p) => p.durationDays <= 31);
  }
  if (periodFilter.value === 'yearly') {
    return plans.value.filter((p) => p.durationDays >= 365);
  }
  return plans.value;
});

const filtered = computed(() => {
  const q = searchQ.value.trim().toLowerCase();
  return periodFiltered.value.filter(p =>
    !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
  );
});

/** Có card để render — quyết định vùng content có chồng lên hero gradient không. */
const hasCards = computed(() => !loading.value && filtered.value.length > 0);

// ============================================================================
// Visual presets — theo đúng ngôn ngữ PricingComponent: màu đặt trong
// map/ternary (KHÔNG để class màu ở static class) để tránh 2 rule cùng
// specificity mà thứ tự stylesheet quyết định (JIT append có thể đảo thứ tự).
// ============================================================================

/** Icon xoay vòng theo index card — các sắc pastel cùng họ blue (không nhiều màu). */
const ICON_PRESETS: { icon: Component; cls: string }[] = [
  { icon: Gift,   cls: 'bg-[#eff6ff] shadow-[0_3px_8px_rgba(23,104,204,0.10)]' },
  { icon: Gem,    cls: 'bg-[#e0f2fe] shadow-[0_3px_8px_rgba(23,104,204,0.12)]' },
  { icon: Crown,  cls: 'bg-[#dbeafe] shadow-[0_3px_8px_rgba(23,104,204,0.10)]' },
  { icon: Zap,    cls: 'bg-[#eff6ff] shadow-[0_3px_8px_rgba(23,104,204,0.10)]' },
  { icon: Star,   cls: 'bg-[#e0f2fe] shadow-[0_3px_8px_rgba(23,104,204,0.12)]' },
  { icon: Rocket, cls: 'bg-[#dbeafe] shadow-[0_3px_8px_rgba(23,104,204,0.10)]' },
];
const iconFor = (i: number): { icon: Component; cls: string } => ICON_PRESETS[i % ICON_PRESETS.length];

/** Trạng thái hiển thị của gói (isActive null/undefined coi như active — port PlansView). */
const isActivePlan = (p: Plan): boolean => p.isActive !== false;

/**
 * Nút "Chỉnh sửa" — copy nguyên BUTTON_CLASS của PricingComponent (variant
 * primary cho gói đang bán, outline cho gói bị ẩn).
 */
const EDIT_BUTTON = {
  primary:
    'cursor-pointer bg-blue-700 bg-gradient-to-br from-[#0d6ee8] to-[#075bc9] border-[1.5px] border-[#075bc9] text-white shadow-[0_4px_10px_rgba(7,91,201,0.16)] hover:shadow-[0_6px_14px_rgba(7,91,201,0.22)] hover:-translate-y-px',
  outline:
    'cursor-pointer bg-white border-[1.5px] border-[#0d6ee8] text-[#075bc9] hover:bg-[#f5f9ff] hover:-translate-y-px',
} as const;

/**
 * Decorative panels 2 bên vùng gradient — 3 lớp mỗi bên, càng sâu càng mờ
 * (scale từ mockup candidate cho vừa hero thấp hơn).
 */
const DECOR_LEFT = [
  'left-0 top-[168px] w-[92px] h-[190px] rounded-r-[22px] [animation-delay:-1.2s]',
  'left-0 top-[196px] w-[150px] h-[170px] rounded-r-[22px] opacity-[0.82] [animation-delay:-2.6s]',
  'left-0 top-[224px] w-[210px] h-[150px] rounded-r-[22px] opacity-[0.65] [animation-delay:-4s]',
] as const;

const DECOR_RIGHT = [
  'right-0 top-[168px] w-[92px] h-[190px] rounded-l-[22px] [animation-delay:-1.9s]',
  'right-0 top-[196px] w-[150px] h-[170px] rounded-l-[22px] opacity-[0.82] [animation-delay:-3.3s]',
  'right-0 top-[224px] w-[210px] h-[150px] rounded-l-[22px] opacity-[0.65] [animation-delay:-4.7s]',
] as const;

// ============================================================================
// Helpers hiển thị
// ============================================================================

/** Giá theo chuẩn candidate: full number "199.000 ₫", 0đ → "Miễn phí". */
function priceText(plan: Plan): string {
  const n = Number(plan.priceVnd);
  if (n === 0) return 'Miễn phí';
  return `${n.toLocaleString('vi-VN')} ₫`;
}

/** Chu kỳ sử dụng: map các duration phổ biến sang nhãn ngắn như candidate. */
function periodText(days: number): string {
  if (days === 30) return '/ tháng';
  if (days === 365) return '/ năm';
  return `/ ${days} ngày`;
}

// ============================================================================
// Số liệu quản lý TỪ DB — BE trả subscriberCount (sub đang hiệu lực) +
// revenueVnd (tổng payments đã paid) trên từng plan khi truyền
// ?includeStats=true. Thiếu field → hiển thị "—". Doanh thu làm tròn triệu
// để gọn card.
// ============================================================================
const formatUsers = (n: number | undefined): string =>
  n === undefined ? '—' : n.toLocaleString('vi-VN');
const formatRevenue = (vnd: string | number | undefined): string => {
  if (vnd === undefined) return '—';
  const n = Number(vnd);
  if (n === 0) return '0đ';
  // >= 1 tỷ: đơn vị "tỷ" — 1.000.000.000 → "1tỷ", 1.500.000.000 → "1,5tỷ",
  // >= 10 tỷ làm tròn nguyên.
  if (n >= 1_000_000_000) {
    const ty = n / 1_000_000_000;
    const text =
      ty >= 10
        ? Math.round(ty).toLocaleString('vi-VN')
        : ty.toFixed(1).replace('.', ',').replace(',0', '');
    return `${text}tỷ`;
  }
  // < 1 triệu: full số — 900.000 → "900.000₫" (không làm tròn thành 1tr)
  if (n < 1_000_000) return `${n.toLocaleString('vi-VN')}₫`;
  // < 10 triệu: 1 chữ số thập phân — 1.500.000 → "1,5tr" (tránh thành 2tr)
  if (n < 10_000_000) {
    const text = (n / 1_000_000).toFixed(1).replace('.', ',').replace(',0', '');
    return `${text}tr`;
  }
  // >= 10 triệu: làm tròn nguyên — 171.200.000 → "171tr"
  return `${Math.round(n / 1_000_000).toLocaleString('vi-VN')}tr`;
};

/** Format giá trị quota theo đúng chuẩn candidate: -1 → "Không giới hạn", số → "N lượt". */
function formatQuota(v: unknown): string {
  if (isUnlimitedQuota(v)) return 'Không giới hạn';
  return `${Number(v)} lượt`;
}

/**
 * Quyền lợi hiển thị trên card — CHỈ liệt kê tính năng gói hỗ trợ (key thiếu
 * hoặc 0 bị ẨN, không dùng dấu ✕ như bản admin cũ) và format giống hệt card
 * candidate để hai trang đồng nhất.
 */
function supportedQuotas(plan: Plan): { label: string; value: string }[] {
  const features = plan.features as Record<string, unknown>;
  return QUOTA_FIELDS
    .filter(f => {
      const v = features[f.key];
      return v !== undefined && v !== null && Number(v) !== 0;
    })
    .map(f => ({ label: f.label, value: formatQuota(features[f.key]) }));
}

function getPlanDescription(plan: Plan): string {
  const price = Number(plan.priceVnd);
  if (price === 0) return 'Trải nghiệm miễn phí các tính năng cơ bản nhất.';

  const features = plan.features as Record<string, unknown>;
  const isUnlimitedPost = features.job_post === undefined || isUnlimitedQuota(features.job_post);
  const hasAI =
    Number(features.ai_cv_parsed) > 0 ||
    Number(features.ai_cv_analysis) > 0 ||
    Number(features.ai_cv_match) > 0 ||
    Number(features.job_generation) > 0;

  if (isUnlimitedPost && hasAI) return 'Giải pháp cao cấp với quyền năng AI không giới hạn.';
  if (hasAI) return 'Nâng tầm hiệu suất tuyển dụng với công cụ AI thông minh.';
  if (price >= 1000000) return 'Mở rộng quy mô tuyển dụng với ngân sách tối ưu.';
  return 'Cung cấp đầy đủ tính năng cần thiết để tuyển dụng hiệu quả.';
}

function formatPlanDescription(plan: Plan): string {
  if (typeof plan.description === 'string' && plan.description.trim()) {
    return plan.description.trim();
  }
  if (plan.description && typeof plan.description === 'object') {
    const candidate = plan.description.candidate?.trim();
    const employer = plan.description.employer?.trim();
    const other = Object.values(plan.description).find((value) => value.trim());
    if (candidate || employer || other) return candidate || employer || other || '';
  }
  return getPlanDescription(plan);
}

// ============================================================================
// Modal Tạo / Sửa — port nguyên từ PlansView
// ============================================================================
const modalOpen = ref(false);
const modalMode = ref<'create' | 'edit'>('create');
const saving = ref(false);
const editingId = ref<string | null>(null);
const descriptionLocale = ref<'candidate' | 'employer' | null>(null);

interface FormState {
  code: string;
  name: string;
  description: string;
  priceVnd: string;
  durationDays: string;
  isActive: boolean;
  /** Giá trị ô input — không bao giờ chứa sentinel -1 (vô hạn qua toggle riêng). */
  quotas: Record<string, string>;
  /** Bật = quota đó "Không giới hạn" (lưu -1 xuống server). */
  unlimited: Record<string, boolean>;
}

const emptyForm = (): FormState => ({
  code: '',
  name: '',
  description: '',
  priceVnd: '',
  durationDays: '30',
  isActive: true,
  quotas: Object.fromEntries(QUOTA_FIELDS.map(f => [f.key, ''])),
  unlimited: Object.fromEntries(QUOTA_FIELDS.map(f => [f.key, false])),
});

/** Bật/tắt "Không giới hạn" cho 1 quota — bật thì xoá số đang nhập. */
function toggleUnlimited(key: string) {
  const next = !form.value.unlimited[key];
  form.value.unlimited[key] = next;
  if (next) form.value.quotas[key] = '';
}

/**
 * Ô quota KHÔNG bị khoá khi đang ∞ — user gõ số vào ô đang vô hạn thì
 * tự bỏ chế độ ∞ và lấy số đó. Không nhập gì → vẫn giữ nguyên ∞.
 */
function onQuotaInput(key: string) {
  if (form.value.unlimited[key] && form.value.quotas[key] !== '') {
    form.value.unlimited[key] = false;
  }
}

const form = ref<FormState>(emptyForm());
const hasLegacyApplyQuota = computed(() => {
  const plan = plans.value.find((item) => item.id === editingId.value);
  return modalMode.value === 'edit' && plan?.features.apply !== undefined;
});

function openCreate() {
  modalMode.value = 'create';
  editingId.value = null;
  descriptionLocale.value = null;
  form.value = emptyForm();
  modalOpen.value = true;
}

function openEdit(plan: Plan) {
  modalMode.value = 'edit';
  editingId.value = plan.id;
  const features = plan.features as Record<string, unknown>;
  const description =
    plan.description && typeof plan.description === 'object'
      ? plan.description
      : null;
  descriptionLocale.value = description
    ? description.candidate?.trim()
      ? 'candidate'
      : description.employer?.trim()
        ? 'employer'
        : 'candidate'
    : null;
  form.value = {
    code: plan.code,
    name: plan.name,
    description:
      typeof plan.description === 'string'
        ? plan.description
        : description?.[descriptionLocale.value ?? 'candidate'] ?? '',
    priceVnd: plan.priceVnd,
    durationDays: String(plan.durationDays),
    isActive: plan.isActive !== false,
    quotas: Object.fromEntries(
      QUOTA_FIELDS.map(f => {
        const v = features[f.key];
        // Thiếu/0/-1 → input trống (-1 thể hiện qua toggle ∞, không lộ sentinel).
        if (v === undefined || v === null || Number(v) === 0 || isUnlimitedQuota(v)) return [f.key, ''];
        return [f.key, String(v)];
      })
    ),
    unlimited: Object.fromEntries(
      QUOTA_FIELDS.map(f => [f.key, isUnlimitedQuota(features[f.key])]),
    ),
  };
  modalOpen.value = true;
}

function buildPayload(): PlanCreatePayload {
  const code = form.value.code.trim().toLowerCase().replace(/\s+/g, '_');
  const currentPlan = editingId.value
    ? plans.value.find((plan) => plan.id === editingId.value)
    : undefined;
  const features: Record<string, unknown> = currentPlan
    ? { ...currentPlan.features }
    : {};
  for (const f of QUOTA_FIELDS) {
    // Toggle ∞ bật → lưu sentinel -1 (server hiểu "Không giới hạn").
    if (form.value.unlimited[f.key]) {
      features[f.key] = UNLIMITED_SENTINEL;
      continue;
    }
    const val = form.value.quotas[f.key];
    if (val !== '' && val !== undefined) {
      features[f.key] = Number(val);
    } else {
      delete features[f.key];
    }
  }
  const descriptionText = form.value.description.trim();
  const localizedDescription =
    modalMode.value === 'edit' &&
    currentPlan?.description &&
    typeof currentPlan.description === 'object' &&
    descriptionLocale.value
      ? {
          ...currentPlan.description,
          [descriptionLocale.value]: descriptionText,
        }
      : undefined;
  return {
    code,
    name: form.value.name.trim(),
    description: localizedDescription ?? (descriptionText || null),
    priceVnd: Number(form.value.priceVnd),
    durationDays: Number(form.value.durationDays),
    features,
    isActive: form.value.isActive,
  };
}

async function handleSave() {
  if (saving.value) return;
  const payload = buildPayload();
  if (!payload.code) return toast.error('Mã gói (code) không được để trống');
  if (!/^[a-z0-9_]+$/.test(payload.code)) return toast.error('Mã gói chỉ gồm chữ thường, số và dấu _');
  if (!payload.name) return toast.error('Tên gói không được để trống');
  const hasSupportedQuota = QUOTA_FIELDS.some((field) => {
    const value = form.value.quotas[field.key];
    return form.value.unlimited[field.key] || (value !== '' && value !== undefined);
  });
  if (!hasSupportedQuota && modalMode.value === 'create') {
    return toast.error('Gói phải có ít nhất 1 giới hạn sử dụng (điền số cụ thể, hoặc -1 = không giới hạn)');
  }
  const badQuota = QUOTA_FIELDS.find(f => {
    const val = form.value.quotas[f.key];
    return val !== '' && val !== undefined && Number(val) < -1;
  });
  if (badQuota) return toast.error(`"${badQuota.label}" chỉ nhận -1 (không giới hạn) hoặc số >= 0`);
  if (isNaN(payload.priceVnd) || payload.priceVnd < 0) return toast.error('Giá không hợp lệ');
  if (isNaN(payload.durationDays) || payload.durationDays <= 0) return toast.error('Thời hạn phải > 0 ngày');

  saving.value = true;
  try {
    if (modalMode.value === 'create') {
      await planApi.create(payload);
      toast.success('Đã tạo gói dịch vụ mới!');
    } else {
      await planApi.update(editingId.value!, payload);
      toast.success('Đã cập nhật gói dịch vụ!');
    }
    modalOpen.value = false;
    await fetchPlans();
  } catch (e: any) {
    toast.error('Lỗi: ' + (e?.response?.data?.message ?? e.message));
  } finally {
    saving.value = false;
  }
}

// ============================================================================
// Deactivate / Reactivate — port nguyên từ PlansView
// ============================================================================
const deactivateTarget = ref<Plan | null>(null);
const deactivating = ref(false);

function askDeactivate(plan: Plan) {
  deactivateTarget.value = plan;
}

/** Đóng modal confirm tắt gói (chặn đóng khi đang gọi API). */
function cancelDeactivate() {
  if (deactivating.value) return;
  deactivateTarget.value = null;
}

async function confirmDeactivate() {
  if (!deactivateTarget.value || deactivating.value) return;
  deactivating.value = true;
  try {
    await planApi.update(deactivateTarget.value.id, { isActive: false });
    toast.success(`Đã ẩn gói "${deactivateTarget.value.name}"`);
    deactivateTarget.value = null;
    await fetchPlans();
  } catch (e: any) {
    toast.error('Thao tác thất bại: ' + e.message);
  } finally {
    deactivating.value = false;
  }
}

async function reactivate(plan: Plan) {
  try {
    await planApi.update(plan.id, { isActive: true });
    toast.success(`Đã mở lại gói "${plan.name}"`);
    await fetchPlans();
  } catch (e: any) {
    toast.error('Mở gói thất bại: ' + e.message);
  }
}
</script>

<template>
  <div class="font-poppins min-h-screen bg-gray-50 px-4 py-6 sm:px-6 sm:py-8">
    <div class="mx-auto max-w-6xl">

      <!-- ===== SECTION CHÍNH: như trang candidate — khối trắng bo góc, ::before
           thay bằng khối gradient absolute phía trên, vùng card chồng lên mép ===== -->
      <section
        class="anim-fade-up relative overflow-hidden rounded-[20px] bg-white shadow-[0_10px_40px_rgba(30,60,100,0.10)]"
      >
        <!-- ===== HERO: gradient blue đúng palette candidate ===== -->
        <div
          class="relative overflow-hidden bg-[linear-gradient(180deg,#0758c8_0%,#1768d2_55%,#4b83cf_100%)] px-5 pt-8 pb-28 sm:px-8 sm:pt-10"
        >
          <!-- Decorative panels — chỉ hiện từ md lên để không rối trên mobile -->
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
            <!-- Hàng 1: nhận diện (trái) + stats (phải — lấp khoảng trống mé trên) -->
            <div class="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
              <div class="min-w-0">
                <span
                  class="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-[2px]"
                >
                  <Sparkles class="h-3 w-3" />
                  Plan Management
                </span>

                <h1 class="mt-3 text-[26px] font-semibold leading-[1.15] tracking-[-1px] text-white sm:text-[32px]">
                  Gói dịch vụ
                </h1>

                <p class="mt-2 max-w-[560px] text-[13.5px] leading-[1.6] text-white/85">
                  Quản lý các gói dịch vụ của hệ thống — thiết lập giá, chu kỳ sử dụng,
                  giới hạn tính năng và hiển thị gói cho người dùng.
                </p>
              </div>

              <!-- Stats — 2 tile KPI dựng đứng: số to trên, nhãn dưới, căn giữa
                   dọc theo khối nhận diện để không hở đáy -->
              <div class="flex shrink-0 items-center gap-3">
                <div
                  class="w-[150px] rounded-2xl border border-white/30 bg-white/20 px-4 py-3 text-center shadow-[0_4px_14px_rgba(0,0,0,0.12)] backdrop-blur-[2px]"
                >
                  <p class="text-[28px] font-bold leading-none tabular-nums text-white">
                    {{ totalAll }}
                  </p>
                  <p class="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/70">
                    Tổng gói
                  </p>
                </div>

                <div
                  class="w-[150px] rounded-2xl border border-white/30 bg-white/20 px-4 py-3 text-center shadow-[0_4px_14px_rgba(0,0,0,0.12)] backdrop-blur-[2px]"
                >
                  <p class="text-[28px] font-bold leading-none tabular-nums text-white">
                    {{ totalActive }}
                  </p>
                  <p class="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/70">
                    Đang hiển thị
                  </p>
                </div>
              </div>
            </div>

            <!-- Hàng tiện ích: search + hiện gói ẩn + làm mới + thêm gói -->
            <div class="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div class="relative h-[46px] min-w-0 flex-1">
                <Search
                  class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8298b8]"
                />
                <input
                  v-model="searchQ"
                  type="text"
                  placeholder="Tìm theo tên hoặc mã gói..."
                  class="h-full w-full rounded-2xl border-0 bg-white pl-11 pr-4 text-sm text-[#17243a] shadow-[0_5px_20px_rgba(0,0,0,0.14)] outline-none placeholder:text-[#9fb2cc] focus:ring-2 focus:ring-white/70"
                />
              </div>

              <div
                class="flex h-[46px] shrink-0 items-center gap-2.5 rounded-2xl bg-white px-4 shadow-[0_5px_20px_rgba(0,0,0,0.14)]"
              >
                <button
                  type="button"
                  class="relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors"
                  :class="includeInactive ? 'bg-[#075bc9]' : 'bg-gray-200'"
                  title="Hiện cả các gói đã tắt (inactive)"
                  @click="includeInactive = !includeInactive; fetchPlans()"
                >
                  <span
                    class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform"
                    :class="includeInactive ? 'translate-x-4' : 'translate-x-0'"
                  />
                </button>
                <span class="whitespace-nowrap text-sm font-medium text-[#3d5578]">
                  Hiện gói ẩn
                </span>
              </div>

              <button
                type="button"
                :disabled="loading"
                class="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-white/50 text-white transition-[background-color,transform] duration-200 hover:bg-white/10 active:scale-[0.97] disabled:opacity-50"
                title="Làm mới danh sách"
                aria-label="Làm mới danh sách"
                @click="fetchPlans"
              >
                <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': loading }" />
              </button>

              <button
                type="button"
                class="inline-flex h-[46px] shrink-0 items-center gap-2 rounded-2xl bg-white px-5 text-sm font-semibold text-[#075bc9] shadow-[0_4px_14px_rgba(0,0,0,0.16)] transition-[transform,box-shadow] duration-200 hover:-translate-y-px hover:shadow-[0_6px_18px_rgba(0,0,0,0.20)] active:scale-[0.98]"
                @click="openCreate"
              >
                <Plus class="h-4 w-4" />
                Thêm gói mới
              </button>
            </div>

            <!-- Lọc chu kỳ — nằm dưới hàng tiện ích, căn giữa -->
            <div class="mt-4 flex justify-center">
              <!-- Tabs chu kỳ — style pill trắng + ngưỡng lọc giống candidate;
                   tab "Tất cả" để admin không mất gói thời hạn lạ khỏi màn quản lý -->
              <div
                class="flex h-[46px] shrink-0 items-center gap-1 rounded-2xl bg-white p-[5px] shadow-[0_5px_20px_rgba(0,0,0,0.14)]"
              >
                <button
                  v-for="opt in PERIOD_FILTERS"
                  :key="opt.value"
                  type="button"
                  class="h-full cursor-pointer rounded-xl px-4 text-[13px] font-medium transition-[background,color,box-shadow] duration-200 active:scale-[0.97]"
                  :class="
                    periodFilter === opt.value
                      ? 'bg-[#075bc9] text-white shadow-[0_3px_10px_rgba(7,90,201,0.25)]'
                      : 'bg-transparent text-[#17243a] hover:text-[#075bc9]'
                  "
                  @click="periodFilter = opt.value"
                >
                  {{ opt.label }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- ===== CONTENT: vùng card chồng lên mép gradient (như candidate) ===== -->
        <div
          class="relative z-[5] px-5 pb-9 sm:px-8"
          :class="loading || hasCards ? '-mt-20' : 'pt-8'"
        >
          <!-- Loading — skeleton cùng hình dáng card (như candidate) -->
          <div v-if="loading" class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            <div
              v-for="n in 3"
              :key="n"
              class="h-[400px] animate-pulse rounded-xl bg-slate-100"
            ></div>
          </div>

          <!-- Empty -->
          <div
            v-else-if="filtered.length === 0"
            class="flex flex-col items-center justify-center py-16 text-center"
          >
            <div
              class="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#eff6ff] shadow-[0_3px_8px_rgba(23,104,204,0.10)]"
            >
              <Package class="h-6 w-6 text-[#075bc9]" />
            </div>
            <p class="font-semibold text-[#17243a]">
              {{ searchQ ? 'Không tìm thấy gói phù hợp' : 'Chưa có gói dịch vụ nào' }}
            </p>
            <p class="mt-1 text-sm text-[#8298b8]">
              {{ searchQ ? 'Thử từ khoá khác hoặc xoá bộ lọc tìm kiếm' : 'Bấm "Thêm gói mới" để tạo gói đầu tiên' }}
            </p>
          </div>

          <!-- Cards — đúng anatomy card candidate + thành phần quản lý -->
          <div v-else class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            <article
              v-for="(plan, i) in filtered"
              :key="plan.id"
              class="anim-fade-up group relative flex flex-col rounded-xl border bg-white p-[20px_18px] shadow-[0_8px_24px_rgba(30,60,100,0.10)] transition-all duration-300"
              :style="{ animationDelay: `${100 + i * 80}ms` }"
              :class="
                isActivePlan(plan)
                  ? 'border-[#1e4678]/[0.07] hover:-translate-y-0.5 hover:shadow-[0_14px_36px_rgba(30,60,100,0.20)]'
                  : 'border-dashed border-gray-300'
              "
            >
              <!-- Lớp phủ trắng mờ khi gói bị ẩn — làm mờ nội dung mà KHÔNG
                   dùng opacity trên card (opacity làm nền gradient hero phía
                   dưới hở xuyên qua card — lỗi UI đã gặp) -->
              <div
                v-if="!isActivePlan(plan)"
                class="pointer-events-none absolute inset-0 z-20 rounded-xl bg-white/60"
              ></div>
              <!-- Icon + tên + mã + chip trạng thái (vừa hiển thị trạng thái
                   vừa là nút tắt/bật gói — thay cho badge tĩnh) -->
              <div class="mb-4 flex items-center gap-3">
                <div
                  class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#075bc9] transition-transform duration-300 group-hover:scale-105"
                  :class="iconFor(i).cls"
                >
                  <component :is="iconFor(i).icon" class="h-5 w-5" />
                </div>

                <div class="min-w-0 flex-1">
                  <h2
                    class="truncate text-[16px] font-bold leading-tight text-[#17243a]"
                    :title="plan.name"
                  >
                    {{ plan.name }}
                  </h2>
                  <div class="mt-1 flex items-center gap-1.5">
                    <span
                      class="inline-block rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-[#536a8d]"
                    >
                      {{ plan.code }}
                    </span>
                  </div>
                </div>

                <!-- Chip trạng thái = nút tắt/bật gói: Đang mở (xanh lá) vs Đã ẩn (xám) -->
                <button
                  type="button"
                  class="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-150"
                  :class="
                    isActivePlan(plan)
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 hover:border-emerald-300'
                      : 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200 hover:border-slate-300'
                  "
                  :title="isActivePlan(plan) ? 'Gói đang mở — bấm để ẩn gói' : 'Gói đã ẩn — bấm để mở lại gói'"
                  :aria-label="isActivePlan(plan) ? 'Ẩn gói này' : 'Mở lại gói này'"
                  @click="isActivePlan(plan) ? askDeactivate(plan) : reactivate(plan)"
                >
                  <Eye v-if="isActivePlan(plan)" class="h-3.5 w-3.5 text-emerald-600" />
                  <EyeOff v-else class="h-3.5 w-3.5 text-slate-400" />
                  {{ isActivePlan(plan) ? 'Đang mở' : 'Đã ẩn' }}
                </button>
              </div>

              <!-- Giá + chu kỳ -->
              <div class="flex items-baseline gap-2">
                <span class="text-[26px] font-[650] leading-none tracking-[-0.6px] text-[#17243a]">
                  {{ priceText(plan) }}
                </span>
                <span v-if="Number(plan.priceVnd) !== 0" class="text-xs font-medium text-[#536a8d]">
                  {{ periodText(plan.durationDays) }}
                </span>
              </div>

              <!-- Mô tả — ưu tiên description admin nhập, fallback theo giá/tính năng.
                   min-h 3 dòng (63px) để vùng giá+mô tả thẳng hàng nhau giữa các card -->
              <p class="mb-5 mt-2.5 min-h-[63px] text-[13.5px] leading-[1.55] text-[#536a8d]">
                {{ formatPlanDescription(plan) }}
              </p>

              <!-- Quyền lợi — format GIỐNG HỆT card candidate: chỉ liệt kê tính
                   năng gói hỗ trợ, dạng "Ứng tuyển: Không giới hạn" -->
              <ul class="flex list-none flex-col gap-[13px]">
                <li
                  v-for="feature in supportedQuotas(plan)"
                  :key="feature.label"
                  class="flex items-center gap-2.5 text-[13.5px] leading-[1.35] text-[#3d5578]"
                >
                  <span
                    class="flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full bg-[#1268dc] text-[10px] font-bold text-white"
                  >
                    ✓
                  </span>

                  <span>
                    {{ feature.label }}:
                    <strong class="font-semibold text-[#263a5b]">{{ feature.value }}</strong>
                  </span>
                </li>
              </ul>

              <!-- Cụm đáy: số liệu + nút chỉnh sửa — neo xuống đáy card (mt-auto)
                   để mọi card cùng hàng grid thẳng đáy nhau; khoảng trống do số
                   quyền lợi khác nhau sẽ nằm ở vùng quyền lợi phía trên thay vì
                   hở rãnh ngay trước nút -->
              <div class="mt-auto pt-5">
                <!-- Số liệu quản lý thật từ DB (?includeStats=true): số sub đang
                     hiệu lực + tổng payments đã PAID của gói -->
                <div
                  class="flex items-center justify-center gap-4 rounded-xl border border-[#e8f1fc] bg-[#f8fbff] px-3.5 py-2.5"
                >
                  <div class="flex items-center gap-2">
                    <Users class="h-3.5 w-3.5 shrink-0 text-[#075bc9]" />
                    <span class="text-[13px] font-semibold tabular-nums text-[#263a5b]">
                      {{ formatUsers(plan.subscriberCount) }}
                    </span>
                    <span class="text-[11px] text-[#8298b8]">người dùng</span>
                  </div>
                  <div class="h-4 w-px bg-[#dbe7f6]" />
                  <div class="flex items-center gap-2">
                    <Wallet class="h-3.5 w-3.5 shrink-0 text-[#075bc9]" />
                    <span class="text-[13px] font-semibold tabular-nums text-[#263a5b]">
                      {{ formatRevenue(plan.revenueVnd) }}
                    </span>
                    <span class="text-[11px] text-[#8298b8]">doanh thu</span>
                  </div>
                </div>

                <button
                  type="button"
                  class="mt-5 h-[46px] w-full rounded-2xl border-[1.5px] text-[13.5px] font-semibold transition-[transform,background-color,box-shadow] duration-200"
                  :class="isActivePlan(plan) ? EDIT_BUTTON.primary : EDIT_BUTTON.outline"
                  @click="openEdit(plan)"
                >
                  Chỉnh sửa
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

    </div>

    <!-- ===== MODAL TẠO / SỬA ===== -->
    <AdminModal
      :open="modalOpen"
      :title="modalMode === 'create' ? 'Thêm gói dịch vụ' : 'Chỉnh sửa gói dịch vụ'"
      @update:open="modalOpen = $event"
    >
      <template #default>
        <form class="space-y-5" @submit.prevent="handleSave">

          <!-- Code + Name -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">
                Mã gói <span class="text-red-500">*</span>
              </label>
              <input
                v-model="form.code"
                type="text"
                placeholder="vd: free, pro_monthly"
                :disabled="modalMode === 'edit'"
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono lowercase outline-none transition focus:border-[#0d6ee8] focus:ring-2 focus:ring-[#dbeafe] disabled:bg-gray-50 disabled:text-gray-400"
              />
              <p class="mt-1 text-xs text-gray-400">
                <template v-if="modalMode === 'edit'">Mã gói không thể thay đổi sau khi tạo.</template>
                <template v-else>Chỉ gồm chữ thường, số và dấu _ (tự động chuyển về chữ thường).</template>
              </p>
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">
                Tên gói <span class="text-red-500">*</span>
              </label>
              <input
                v-model="form.name"
                type="text"
                placeholder="vd: Gói Cơ bản, Gói Pro"
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none transition focus:border-[#0d6ee8] focus:ring-2 focus:ring-[#dbeafe]"
              />
            </div>
          </div>

          <!-- Price + Duration -->
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">
                Giá (VNĐ) <span class="text-red-500">*</span>
              </label>
              <input
                v-model="form.priceVnd"
                type="number"
                min="0"
                placeholder="0 = Miễn phí"
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none transition focus:border-[#0d6ee8] focus:ring-2 focus:ring-[#dbeafe]"
              />
            </div>
            <div>
              <label class="block text-sm font-medium text-gray-700 mb-1">
                Thời hạn (ngày) <span class="text-red-500">*</span>
              </label>
              <input
                v-model="form.durationDays"
                type="number"
                min="1"
                placeholder="30"
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none transition focus:border-[#0d6ee8] focus:ring-2 focus:ring-[#dbeafe]"
              />
            </div>
          </div>

          <!-- Description -->
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">
              {{
                descriptionLocale === 'candidate'
                  ? 'Mô tả ứng viên'
                  : descriptionLocale === 'employer'
                    ? 'Mô tả nhà tuyển dụng'
                    : 'Mô tả gói'
              }}
            </label>
            <textarea
              v-model="form.description"
              rows="3"
              maxlength="300"
              placeholder="vd: Phù hợp với người mới bắt đầu tìm việc, cung cấp các công cụ cần thiết..."
              class="w-full resize-none rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none transition focus:border-[#0d6ee8] focus:ring-2 focus:ring-[#dbeafe]"
            ></textarea>
            <p class="mt-1 text-xs text-gray-400">
              {{
                descriptionLocale
                  ? 'Khi lưu sẽ chỉ cập nhật mô tả này và giữ nguyên mô tả cho vai trò còn lại.'
                  : 'Hiển thị ngay dưới giá trên card gói và trang bảng giá. Để trống sẽ tự sinh mô tả theo tính năng của gói.'
              }}
            </p>
          </div>

          <!-- Quota fields -->
          <div>
            <p class="text-sm font-medium text-gray-700 mb-2">
              Giới hạn sử dụng (Quota)
              <span class="ml-1 text-xs font-normal text-gray-400">— để trống = tắt tính năng · nút ∞ = không giới hạn · gõ số vào ô đang ∞ sẽ tự bỏ vô hạn</span>
            </p>
            <div class="rounded-lg border border-gray-100 bg-gray-50 p-3 space-y-2.5">
              <div
                v-for="q in QUOTA_FIELDS"
                :key="q.key"
                class="flex items-center gap-3"
              >
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span class="text-xs font-medium text-gray-700">{{ q.label }}</span>
                    <span v-if="q.isAI" class="text-[10px] font-semibold bg-[#EFF6FF] text-[#075bc9] rounded-full px-1.5 py-0.5">AI</span>
                  </div>
                  <p class="text-[11px] text-gray-400 mt-0.5">{{ q.description }}</p>
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <input
                    v-model="form.quotas[q.key]"
                    type="number"
                    min="0"
                    :placeholder="form.unlimited[q.key] ? '∞' : '0'"
                    class="w-20 shrink-0 rounded-md border px-2 py-1 text-sm text-right outline-none transition focus:border-[#0d6ee8] focus:ring-1 focus:ring-[#dbeafe]"
                    :class="
                      form.unlimited[q.key]
                        ? 'border-[#93c5fd] bg-[#EFF6FF] text-[#075bc9] placeholder:text-[#075bc9]'
                        : 'border-gray-200 bg-white text-gray-700 placeholder:text-gray-300'
                    "
                    @input="onQuotaInput(q.key)"
                  />
                  <button
                    type="button"
                    class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition"
                    :class="form.unlimited[q.key]
                      ? 'border-[#0d6ee8] bg-[#EFF6FF] text-[#075bc9]'
                      : 'border-gray-200 bg-white text-gray-300 hover:border-[#0d6ee8] hover:text-[#075bc9]'"
                    :title="form.unlimited[q.key] ? 'Bỏ chế độ không giới hạn' : 'Không giới hạn'"
                    @click="toggleUnlimited(q.key)"
                  >
                    <InfinityIcon class="h-4 w-4" />
                  </button>
                </div>
              </div>
              <p v-if="hasLegacyApplyQuota" class="mt-2 text-xs text-amber-700">
                Gói này có cấu hình apply cũ trong DB. Backend hiện không giới hạn số lần ứng tuyển; giá trị cũ sẽ được giữ nguyên khi lưu.
              </p>
            </div>
          </div>

          <!-- isActive toggle -->
          <div class="flex items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-4 py-3">
            <div>
              <p class="text-sm font-medium text-gray-700">Trạng thái hoạt động</p>
              <p class="text-xs text-gray-400 mt-0.5">Gói inactive sẽ ẩn khỏi trang Nâng cấp gói của người dùng</p>
            </div>
            <button
              type="button"
              class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none"
              :class="form.isActive ? 'bg-[#075bc9]' : 'bg-gray-200'"
              @click="form.isActive = !form.isActive"
            >
              <span
                class="absolute top-0.5 left-0.5 inline-block h-4 w-4 rounded-full bg-white shadow transition-transform"
                :class="form.isActive ? 'translate-x-4' : 'translate-x-0'"
              />
            </button>
          </div>

          <!-- Actions -->
          <div class="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button
              type="button"
              class="rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-2 text-sm font-medium text-[#3d5578] hover:bg-slate-50 transition"
              @click="modalOpen = false"
            >
              Hủy
            </button>
            <button
              type="submit"
              :disabled="saving"
              class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-br from-[#0d6ee8] to-[#075bc9] px-4 py-2 text-sm font-semibold text-white shadow-[0_4px_10px_rgba(7,91,201,0.16)] transition hover:shadow-[0_6px_14px_rgba(7,91,201,0.22)] disabled:opacity-50"
            >
              <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
              {{ saving ? 'Đang lưu...' : (modalMode === 'create' ? 'Tạo gói' : 'Lưu thay đổi') }}
            </button>
          </div>
        </form>
      </template>
    </AdminModal>

    <!-- ===== CONFIRM TẮT GÓI — cùng ngôn ngữ modal confirm của candidate
         (panel rounded-2xl, icon cảnh báo tròn amber, nút gradient) ===== -->
    <Transition name="modal-fade">
      <div
        v-if="deactivateTarget"
        class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        @click.self="cancelDeactivate"
      >
        <div
          class="anim-fade-up w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          role="dialog"
          aria-modal="true"
        >
          <!-- Header: icon cảnh báo + tiêu đề -->
          <div class="mb-4 flex items-center gap-3">
            <div
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fef3c7] shadow-[0_3px_8px_rgba(202,138,4,0.15)]"
            >
              <TriangleAlert class="h-5 w-5 text-amber-500" />
            </div>
            <div class="min-w-0">
              <h3 class="text-[17px] font-bold leading-snug text-[#17243a]">
                Tắt gói dịch vụ?
              </h3>
              <p class="mt-0.5 text-xs text-[#8298b8]">
                Thao tác có thể hoàn tác bất cứ lúc nào
              </p>
            </div>
          </div>

          <!-- Gói sẽ bị tắt — nhắc lại tên + giá để admin tránh bấm nhầm -->
          <div
            class="mb-4 flex items-center gap-3 rounded-xl border border-[#e8f1fc] bg-[#f8fbff] px-4 py-3"
          >
            <div
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#eff6ff] text-[#075bc9] shadow-[0_3px_8px_rgba(23,104,204,0.10)]"
            >
              <Package class="h-[18px] w-[18px]" />
            </div>
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold text-[#17243a]">
                {{ deactivateTarget.name }}
              </p>
              <p class="text-xs text-[#8298b8]">
                {{ priceText(deactivateTarget) }}
                <template v-if="Number(deactivateTarget.priceVnd) !== 0">
                  {{ periodText(deactivateTarget.durationDays) }}
                </template>
              </p>
            </div>
          </div>

          <p class="mb-6 text-[13.5px] leading-relaxed text-[#536a8d]">
            Gói sẽ bị ẩn khỏi trang bảng giá và người dùng không thể mua mới.
            Subscription đang hoạt động
            <strong class="font-semibold text-[#263a5b]">không bị ảnh hưởng</strong>.
            Bạn có thể bật lại gói bất cứ lúc nào bằng chip trạng thái trên card.
          </p>

          <!-- Actions -->
          <div class="flex justify-end gap-3">
            <button
              type="button"
              class="rounded-xl border-[1.5px] border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-[#3d5578] transition hover:bg-slate-50"
              @click="cancelDeactivate"
            >
              Hủy
            </button>
            <button
              type="button"
              :disabled="deactivating"
              class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-br from-[#ef4444] to-[#dc2626] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_4px_10px_rgba(220,38,38,0.20)] transition hover:shadow-[0_6px_14px_rgba(220,38,38,0.28)] disabled:opacity-50"
              @click="confirmDeactivate"
            >
              <Loader2 v-if="deactivating" class="h-4 w-4 animate-spin" />
              {{ deactivating ? 'Đang xử lý...' : 'Ẩn gói' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* Hiệu ứng trang — keyframes + transition (phần còn lại là Tailwind utility).
   fill-mode: backwards — giữ state "from" trong khoảng delay (tránh flash),
   chạy xong trả style tự nhiên để hover transform hoạt động bình thường. */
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

/* Backdrop confirm modal — fade mượt khi mở/đóng (panel dùng anim-fade-up) */
.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.18s ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}

/* Tôn trọng cài đặt giảm chuyển động của người dùng */
@media (prefers-reduced-motion: reduce) {
  .anim-fade-up,
  .anim-float {
    animation: none;
  }
}
</style>
