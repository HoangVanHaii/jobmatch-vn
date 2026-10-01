<script setup lang="ts">
/**
 * PlansView — trang quản lý Gói dịch vụ cho Admin (/admin/plans).
 *
 * Design: áp dụng ngôn ngữ của mockup bảng giá candidate (test.vue) —
 * hero gradient indigo + decorative panels trôi lơ lửng, entrance animation
 * fade-up stagger, card mềm với icon tròn pastel + badge ✓ — nhưng đổi
 * tông blue → indigo cho nhất quán với accent khu vực Admin.
 *
 * Cấu trúc:
 *   1. Hero gradient: title + stats + actions + toolbar (search / toggle inactive)
 *   2. Content trắng: grid card gói (1/2/3 cột)
 *   3. Modal tạo/sửa + Confirm tắt gói (giữ nguyên logic cũ)
 *
 * Color theme: indigo (nhất quán với accent màu Admin)
 */
import { ref, computed, onMounted, type Component } from 'vue';
import { useToastStore } from '@stores/toast';
import { planApi } from '@/services/plan.api';
import AdminModal from '@components/admin/AdminModal.vue';
import ConfirmModal from '@components/common/ConfirmModal.vue';
import {
  Plus, RefreshCw, Package, Loader2, Search, Sparkles,
  Gift, Gem, Crown, Zap, Star, Rocket,
} from 'lucide-vue-next';
import type { Plan, PlanCreatePayload } from '@/types/plan';

const toast = useToastStore();

// ============================================================================
// State
// ============================================================================
const plans = ref<Plan[]>([]);
const loading = ref(false);
const includeInactive = ref(false);
const searchQ = ref('');
const totalAll = ref(0);
const totalActive = computed(() => plans.value.filter(p => p.isActive !== false).length);

// ============================================================================
// Quota keys — mirror với backend/src/service/plan.service.ts
// ============================================================================
interface QuotaField {
  key: string;
  label: string;
  description: string;
  isAI?: boolean;
}
const QUOTA_FIELDS: QuotaField[] = [
  { key: 'apply',          label: 'Lượt ứng tuyển',        description: 'Số lần Ứng viên có thể apply trong kỳ' },
  { key: 'job_post',       label: 'Số tin đăng',            description: 'Số tin tuyển dụng Nhà tuyển dụng được đăng trong kỳ' },
  { key: 'ai_cv_parsed',   label: 'AI trích xuất CV',       description: 'Số lần dùng AI đọc & điền thông tin CV', isAI: true },
  { key: 'ai_cv_analysis', label: 'AI phân tích CV với công việc', description: 'Số lần AI chấm điểm độ phù hợp giữa CV và tin tuyển dụng', isAI: true },
  { key: 'job_generation', label: 'AI tạo mô tả công việc', description: 'Số lần AI viết mô tả tin tuyển dụng tự động', isAI: true },
];

// ============================================================================
// Visual presets — theo test.vue: màu đặt trong map/ternary (KHÔNG để class
// màu ở static class) để tránh 2 rule cùng specificity mà thứ tự stylesheet
// quyết định (JIT append có thể đảo thứ tự → class bị đè).
// ============================================================================

/** Icon + nền pastel xoay vòng theo index card — mỗi gói một sắc riêng. */
const ICON_PRESETS: { icon: Component; cls: string }[] = [
  { icon: Gift,   cls: 'bg-[#eef2ff] text-[#4f46e5] shadow-[0_3px_8px_rgba(79,70,229,0.12)]' },
  { icon: Gem,    cls: 'bg-[#f0f9ff] text-[#0284c7] shadow-[0_3px_8px_rgba(2,132,199,0.12)]' },
  { icon: Crown,  cls: 'bg-[#fff7ed] text-[#ea580c] shadow-[0_3px_8px_rgba(234,88,12,0.12)]' },
  { icon: Zap,    cls: 'bg-[#fdf2f8] text-[#db2777] shadow-[0_3px_8px_rgba(219,39,119,0.12)]' },
  { icon: Star,   cls: 'bg-[#f0fdf4] text-[#16a34a] shadow-[0_3px_8px_rgba(22,163,74,0.12)]' },
  { icon: Rocket, cls: 'bg-[#fefce8] text-[#ca8a04] shadow-[0_3px_8px_rgba(202,138,4,0.12)]' },
];
const iconFor = (i: number): { icon: Component; cls: string } => ICON_PRESETS[i % ICON_PRESETS.length];

/**
 * Style nút "Chỉnh sửa" theo trạng thái gói — gói active dùng primary đậm,
 * gói ẩn dùng outline nhạt (như nút CTA của test.vue).
 */
const EDIT_BUTTON = {
  primary:
    'cursor-pointer bg-[#4f46e5] border-[1.5px] border-[#4338ca] text-white shadow-[0_4px_10px_rgba(79,70,229,0.16)] hover:shadow-[0_6px_14px_rgba(79,70,229,0.22)] hover:-translate-y-px',
  outline:
    'cursor-pointer bg-white border-[1.5px] border-[#c7d2fe] text-[#4f46e5] hover:bg-[#f5f5ff] hover:-translate-y-px',
} as const;

/**
 * Decorative panels 2 bên vùng gradient — 3 lớp mỗi bên, càng sâu càng mờ
 * (thu nhỏ từ mockup test.vue cho vừa hero thấp hơn).
 */
const DECOR_LEFT = [
  'left-0 top-[36px] w-[92px] h-[190px] rounded-r-[20px] [animation-delay:-1.2s]',
  'left-0 top-[64px] w-[150px] h-[170px] rounded-r-[20px] opacity-[0.82] [animation-delay:-2.6s]',
  'left-0 top-[92px] w-[210px] h-[150px] rounded-r-[20px] opacity-[0.65] [animation-delay:-4s]',
] as const;

const DECOR_RIGHT = [
  'right-0 top-[36px] w-[92px] h-[190px] rounded-l-[20px] [animation-delay:-1.9s]',
  'right-0 top-[64px] w-[150px] h-[170px] rounded-l-[20px] opacity-[0.82] [animation-delay:-3.3s]',
  'right-0 top-[92px] w-[210px] h-[150px] rounded-l-[20px] opacity-[0.65] [animation-delay:-4.7s]',
] as const;

// ============================================================================
// Fetch
// ============================================================================
async function fetchPlans() {
  loading.value = true;
  try {
    const res = await planApi.list({ includeInactive: includeInactive.value, page: 1, limit: 100 });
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
// Filter
// ============================================================================
const filtered = computed(() => {
  const q = searchQ.value.trim().toLowerCase();
  return plans.value.filter(p =>
    !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
  );
});

// ============================================================================
// Modal Tạo / Sửa
// ============================================================================
const modalOpen = ref(false);
const modalMode = ref<'create' | 'edit'>('create');
const saving = ref(false);
const editingId = ref<string | null>(null);

interface FormState {
  code: string;
  name: string;
  priceVnd: string;
  durationDays: string;
  isActive: boolean;
  quotas: Record<string, string>;
}

const emptyForm = (): FormState => ({
  code: '',
  name: '',
  priceVnd: '',
  durationDays: '30',
  isActive: true,
  quotas: Object.fromEntries(QUOTA_FIELDS.map(f => [f.key, ''])),
});

const form = ref<FormState>(emptyForm());

function openCreate() {
  modalMode.value = 'create';
  editingId.value = null;
  form.value = emptyForm();
  modalOpen.value = true;
}

function openEdit(plan: Plan) {
  modalMode.value = 'edit';
  editingId.value = plan.id;
  const features = plan.features as Record<string, unknown>;
  form.value = {
    code: plan.code,
    name: plan.name,
    priceVnd: plan.priceVnd,
    durationDays: String(plan.durationDays),
    isActive: plan.isActive !== false,
    quotas: Object.fromEntries(
      QUOTA_FIELDS.map(f => {
        const v = features[f.key];
        if (v === undefined || v === null || Number(v) >= 9999) return [f.key, ''];
        return [f.key, String(v)];
      })
    ),
  };
  modalOpen.value = true;
}

function buildPayload(): PlanCreatePayload {
  const code = form.value.code.trim().toLowerCase().replace(/\s+/g, '_');
  const features: Record<string, unknown> = {};
  for (const f of QUOTA_FIELDS) {
    const val = form.value.quotas[f.key];
    if (val !== '' && val !== undefined) {
      features[f.key] = Number(val);
    }
  }
  if (Object.keys(features).length === 0) {
    features['apply'] = 9999;
  }
  return {
    code,
    name: form.value.name.trim(),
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
// Deactivate / Reactivate
// ============================================================================
const deactivateTarget = ref<Plan | null>(null);
const deactivating = ref(false);

function askDeactivate(plan: Plan) {
  deactivateTarget.value = plan;
}

async function confirmDeactivate() {
  if (!deactivateTarget.value || deactivating.value) return;
  deactivating.value = true;
  try {
    await planApi.update(deactivateTarget.value.id, { isActive: false });
    toast.success(`Đã tắt gói "${deactivateTarget.value.name}"`);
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
    toast.success(`Đã bật lại gói "${plan.name}"`);
    await fetchPlans();
  } catch (e: any) {
    toast.error('Bật gói thất bại: ' + e.message);
  }
}

// ============================================================================
// Helpers
// ============================================================================
function formatPriceNumber(vnd: string | number): string {
  const n = Number(vnd);
  if (n === 0) return 'Miễn phí';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}`;
  return n.toLocaleString('vi-VN');
}

function formatPriceSuffix(vnd: string | number): string {
  const n = Number(vnd);
  if (n === 0) return '';
  if (n >= 1_000_000) return 'tr/kỳ';
  return 'đ/kỳ';
}

function getQuotaValue(plan: Plan, key: string): { label: string, isUnlimited: boolean, isZero: boolean } {
  const v = (plan.features as Record<string, unknown>)[key];
  if (v === undefined || v === null) return { label: 'Không giới hạn', isUnlimited: true, isZero: false };
  const n = Number(v);
  if (n >= 9999) return { label: 'Không giới hạn', isUnlimited: true, isZero: false };
  if (n === 0) return { label: 'Không hỗ trợ', isUnlimited: false, isZero: true };
  return { label: String(n), isUnlimited: false, isZero: false };
}

function getPlanDescription(plan: Plan): string {
  const price = Number(plan.priceVnd);
  if (price === 0) return 'Trải nghiệm miễn phí các tính năng cơ bản nhất.';

  const features = plan.features as Record<string, unknown>;
  const isUnlimitedPost = features.job_post === undefined || Number(features.job_post) >= 9999;
  const hasAI = Number(features.ai_cv_analysis) > 0 || Number(features.job_generation) > 0;

  if (isUnlimitedPost && hasAI) return 'Giải pháp cao cấp với quyền năng AI không giới hạn.';
  if (hasAI) return 'Nâng tầm hiệu suất tuyển dụng với công cụ AI thông minh.';
  if (price >= 1000000) return 'Mở rộng quy mô tuyển dụng với ngân sách tối ưu.';
  return 'Cung cấp đầy đủ tính năng cần thiết để tuyển dụng hiệu quả.';
}
</script>

<template>
  <div class="font-poppins min-h-screen bg-gray-50 px-4 py-6 sm:px-6 sm:py-8">
    <div class="mx-auto max-w-6xl">

      <!-- ===== 1. SECTION CHÍNH: hero gradient + content trắng (như test.vue) ===== -->
      <section
        class="anim-fade-up relative overflow-hidden rounded-[20px] bg-white shadow-[0_10px_40px_rgba(30,27,75,0.08)]"
      >
        <!-- ===== HERO: gradient indigo ===== -->
        <div
          class="relative overflow-hidden bg-[linear-gradient(160deg,#312e81_0%,#4338ca_52%,#6d7cf5_100%)]"
        >
          <!-- Decorative panels — chỉ hiện từ md lên để không rối trên mobile -->
          <div class="pointer-events-none absolute inset-0 z-[1] hidden overflow-hidden md:block">
            <div
              v-for="(cls, i) in DECOR_LEFT"
              :key="`l-${i}`"
              class="anim-float absolute bg-white/15 border border-white/10 backdrop-blur-[1px]"
              :class="cls"
            ></div>

            <div
              v-for="(cls, i) in DECOR_RIGHT"
              :key="`r-${i}`"
              class="anim-float absolute bg-white/15 border border-white/10 backdrop-blur-[1px]"
              :class="cls"
            ></div>
          </div>

          <div class="relative z-[5] px-5 pb-7 pt-8 sm:px-8 sm:pb-9 sm:pt-10">
            <!-- Header: title + stats | actions -->
            <div class="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
              <div class="min-w-0">
                <span
                  class="mb-3 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-[2px]"
                >
                  <Sparkles class="h-3 w-3" />
                  Plan Management
                </span>

                <h1
                  class="text-[24px] font-semibold leading-[1.2] tracking-[-1px] text-white sm:text-[30px]"
                >
                  Gói dịch vụ
                </h1>
                <p class="mt-2 max-w-[560px] text-[13px] leading-[1.55] text-white/85">
                  Quản lý và theo dõi các gói đăng ký dịch vụ của hệ thống — thiết lập
                  giá, giới hạn sử dụng và hiển thị cho người dùng.
                </p>

                <!-- Stats -->
                <div class="mt-5 flex items-center gap-5">
                  <div class="flex items-baseline gap-1.5">
                    <span class="text-[26px] font-bold leading-none tabular-nums text-white">
                      {{ totalAll }}
                    </span>
                    <span class="text-xs font-medium text-white/75">Tổng gói</span>
                  </div>
                  <div class="h-7 w-px bg-white/25" />
                  <div class="flex items-baseline gap-1.5">
                    <span class="text-[26px] font-bold leading-none tabular-nums text-white">
                      {{ totalActive }}
                    </span>
                    <span class="text-xs font-medium text-white/75">Đang hiển thị</span>
                  </div>
                </div>
              </div>

              <!-- Actions -->
              <div class="flex flex-wrap items-center gap-2.5">
                <!-- Màu nền/chữ đặt 100% trong static class vì 2 nút khác trạng
                     thái hover riêng — không dùng chung rule màu -->
                <button
                  type="button"
                  :disabled="loading"
                  class="inline-flex h-[46px] items-center gap-1.5 rounded-2xl border-[1.5px] border-white/50 px-4 text-sm font-medium text-white transition-[background-color,transform] duration-200 hover:bg-white/10 active:scale-[0.98] disabled:opacity-50"
                  @click="fetchPlans"
                >
                  <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': loading }" />
                  Làm mới
                </button>

                <button
                  type="button"
                  class="inline-flex h-[46px] items-center gap-2 rounded-2xl bg-white px-5 text-sm font-semibold text-[#4338ca] shadow-[0_4px_14px_rgba(0,0,0,0.18)] transition-[transform,box-shadow] duration-200 hover:-translate-y-px hover:shadow-[0_6px_18px_rgba(0,0,0,0.22)] active:scale-[0.98]"
                  @click="openCreate"
                >
                  <Plus class="h-4 w-4" />
                  Thêm gói
                </button>
              </div>
            </div>

            <!-- Toolbar: search + toggle inactive -->
            <div class="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div class="relative h-[46px] flex-1 sm:max-w-md">
                <Search
                  class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"
                />
                <input
                  v-model="searchQ"
                  type="text"
                  placeholder="Tìm theo tên hoặc mã gói..."
                  class="h-full w-full rounded-2xl border-0 bg-white pl-11 pr-4 text-sm text-gray-800 shadow-[0_5px_20px_rgba(30,27,75,0.18)] outline-none placeholder:text-gray-400 focus:ring-2 focus:ring-[#a5b4fc]/70"
                />
              </div>

              <div
                class="flex h-[46px] shrink-0 items-center gap-2.5 rounded-2xl bg-white px-4 shadow-[0_5px_20px_rgba(30,27,75,0.18)]"
              >
                <button
                  type="button"
                  class="relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors"
                  :class="includeInactive ? 'bg-[#4f46e5]' : 'bg-gray-200'"
                  title="Hiện cả các gói đã tắt (inactive)"
                  @click="includeInactive = !includeInactive; fetchPlans()"
                >
                  <span
                    class="inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform"
                    :class="includeInactive ? 'translate-x-4' : 'translate-x-0'"
                  />
                </button>
                <span class="whitespace-nowrap text-sm font-medium text-gray-700">
                  Hiện gói ẩn
                </span>
              </div>
            </div>
          </div>
        </div>

        <!-- ===== CONTENT: trắng ===== -->
        <div class="relative px-5 pb-8 pt-7 sm:px-8">
          <!-- Loading -->
          <div v-if="loading" class="flex items-center justify-center py-20">
            <Loader2 class="h-6 w-6 animate-spin text-[#4f46e5]" />
            <span class="ml-2 text-sm text-gray-500">Đang tải...</span>
          </div>

          <!-- Empty -->
          <div
            v-else-if="filtered.length === 0"
            class="flex flex-col items-center justify-center py-20 text-center"
          >
            <div
              class="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#eef2ff] shadow-[0_3px_8px_rgba(79,70,229,0.12)]"
            >
              <Package class="h-6 w-6 text-[#4f46e5]" />
            </div>
            <p class="font-semibold text-gray-700">Chưa có gói dịch vụ nào</p>
            <p class="mt-1 text-sm text-gray-400">Bấm "Thêm gói" để tạo gói đầu tiên</p>
          </div>

          <!-- Cards -->
          <div v-else class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            <article
              v-for="(plan, i) in filtered"
              :key="plan.id"
              class="anim-fade-up group relative flex flex-col rounded-2xl border bg-white p-[22px_20px] transition-all duration-300"
              :style="{ animationDelay: `${100 + i * 80}ms` }"
              :class="
                plan.isActive !== false
                  ? 'border-[#1e1b4b]/[0.08] shadow-[0_8px_24px_rgba(30,27,75,0.10)] hover:-translate-y-1 hover:shadow-[0_14px_30px_rgba(30,27,75,0.16)]'
                  : 'border-dashed border-gray-300 opacity-70 grayscale-[0.3]'
              "
            >
              <!-- Icon + tên + mã -->
              <div class="mb-4 flex items-center gap-3">
                <div
                  class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-transform duration-300 group-hover:scale-105"
                  :class="iconFor(i).cls"
                >
                  <component :is="iconFor(i).icon" class="h-5 w-5" />
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <h2 class="truncate text-[16px] font-semibold text-gray-900">
                      {{ plan.name }}
                    </h2>
                    <span
                      class="shrink-0 rounded border border-[#e0e7ff] bg-[#eef2ff] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#4f46e5]"
                    >
                      {{ plan.code }}
                    </span>
                  </div>
                  <p class="mt-0.5 text-xs text-gray-400">
                    Thời hạn {{ plan.durationDays }} ngày
                  </p>
                </div>
              </div>

              <!-- Toggle hiển thị — nằm ngay dưới header, tông trung tính đồng
                   bộ với toggle "Hiện gói ẩn" ở hero: indigo = đang hiển thị,
                   xám = đang ẩn -->
              <div class="mb-4 flex items-center gap-2.5 rounded-xl bg-gray-50 px-3 py-2">
                <button
                  type="button"
                  class="relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-150"
                  :class="plan.isActive !== false ? 'bg-[#4f46e5]' : 'bg-gray-200'"
                  :title="plan.isActive !== false ? 'Tắt gói này' : 'Bật lại gói này'"
                  @click="plan.isActive !== false ? askDeactivate(plan) : reactivate(plan)"
                >
                  <span
                    class="absolute top-0.5 left-0.5 inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-150"
                    :class="plan.isActive !== false ? 'translate-x-4' : 'translate-x-0'"
                  />
                </button>
                <span
                  class="min-w-0 text-xs font-medium"
                  :class="plan.isActive !== false ? 'text-gray-600' : 'text-gray-400'"
                >
                  {{ plan.isActive !== false ? 'Đang hiển thị cho người dùng' : 'Đang ẩn khỏi trang nâng cấp' }}
                </span>
              </div>

              <!-- Giá -->
              <div class="mb-2.5 flex items-baseline gap-1.5">
                <span
                  class="text-[28px] font-[650] leading-none tracking-[-0.6px] text-gray-900"
                >
                  {{ formatPriceNumber(plan.priceVnd) }}
                </span>
                <span class="text-xs font-semibold text-gray-500">
                  {{ formatPriceSuffix(plan.priceVnd) }}
                </span>
              </div>

              <!-- Mô tả -->
              <p class="mb-5 min-h-[42px] text-[13.5px] leading-[1.55] text-gray-500">
                {{ getPlanDescription(plan) }}
              </p>

              <!-- Tính năng & giới hạn -->
              <p class="mb-3 text-[11px] font-bold uppercase tracking-widest text-gray-400">
                Tính năng &amp; Giới hạn
              </p>
              <ul class="flex list-none flex-col gap-3">
                <li
                  v-for="q in QUOTA_FIELDS"
                  :key="q.key"
                  class="flex items-start gap-2.5 text-[13.5px] leading-[1.35]"
                  :class="getQuotaValue(plan, q.key).isZero ? 'text-gray-400' : 'text-gray-600'"
                >
                  <span
                    v-if="!getQuotaValue(plan, q.key).isZero"
                    class="flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full bg-[#4f46e5] text-[10px] font-bold text-white"
                  >
                    ✓
                  </span>
                  <span
                    v-else
                    class="flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full bg-gray-200 text-[9px] font-bold text-gray-500"
                  >
                    ✕
                  </span>

                  <span>
                    <strong
                      v-if="getQuotaValue(plan, q.key).isUnlimited"
                      class="font-semibold text-gray-900"
                    >
                      Không giới hạn
                    </strong>
                    <strong
                      v-else-if="!getQuotaValue(plan, q.key).isZero"
                      class="font-semibold text-gray-900"
                    >
                      {{ getQuotaValue(plan, q.key).label }}
                    </strong>
                    {{ q.label }}&nbsp;<span
                      v-if="q.isAI"
                      class="inline-flex items-center rounded-full bg-[#eef2ff] px-1.5 py-px text-[8px] font-bold uppercase tracking-widest text-[#4f46e5]"
                    >
                      AI
                    </span>
                  </span>
                </li>
              </ul>

              <!-- Nút sửa — mt-auto đẩy xuống đáy card -->
              <div class="mt-auto pt-5">
                <button
                  type="button"
                  class="h-[44px] w-full rounded-2xl text-[13.5px] font-semibold transition-[transform,background-color,box-shadow] duration-200"
                  :class="plan.isActive !== false ? EDIT_BUTTON.primary : EDIT_BUTTON.outline"
                  @click="openEdit(plan)"
                >
                  Chỉnh sửa gói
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
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm font-mono lowercase outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition disabled:bg-gray-50 disabled:text-gray-400"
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
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition"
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
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition"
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
                class="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 transition"
              />
            </div>
          </div>

          <!-- Quota fields -->
          <div>
            <p class="text-sm font-medium text-gray-700 mb-2">
              Giới hạn sử dụng (Quota)
              <span class="ml-1 text-xs font-normal text-gray-400">— để trống = không giới hạn, nhập 0 = tắt</span>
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
                    <span v-if="q.isAI" class="text-[10px] font-semibold bg-indigo-100 text-indigo-600 rounded-full px-1.5 py-0.5">AI</span>
                  </div>
                  <p class="text-[11px] text-gray-400 mt-0.5">{{ q.description }}</p>
                </div>
                <input
                  v-model="form.quotas[q.key]"
                  type="number"
                  min="0"
                  placeholder="∞"
                  class="w-24 shrink-0 rounded-md border border-gray-200 bg-white px-2 py-1 text-sm text-right outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-100 transition"
                />
              </div>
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
              :class="[
                'relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none',
                form.isActive ? 'bg-indigo-600' : 'bg-gray-200'
              ]"
              @click="form.isActive = !form.isActive"
            >
              <span
                :class="[
                  'absolute top-0.5 left-0.5 inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
                  form.isActive ? 'translate-x-4' : 'translate-x-0'
                ]"
              />
            </button>
          </div>

          <!-- Actions -->
          <div class="flex justify-end gap-3 pt-2 border-t border-gray-100">
            <button
              type="button"
              class="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition"
              @click="modalOpen = false"
            >
              Hủy
            </button>
            <button
              type="submit"
              :disabled="saving"
              class="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition"
            >
              <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
              {{ saving ? 'Đang lưu...' : (modalMode === 'create' ? 'Tạo gói' : 'Lưu thay đổi') }}
            </button>
          </div>
        </form>
      </template>
    </AdminModal>

    <!-- ===== CONFIRM TẮT ===== -->
    <ConfirmModal
      :open="deactivateTarget !== null"
      title="Tắt gói dịch vụ"
      :message="`Xác nhận tắt gói &quot;${deactivateTarget?.name}&quot;? Gói sẽ ẩn khỏi trang Nâng cấp gói. Subscription hiện tại không bị ảnh hưởng. Bạn có thể bật lại bất cứ lúc nào.`"
      confirm-text="Tắt gói"
      variant="danger"
      :loading="deactivating"
      @confirm="confirmDeactivate"
      @cancel="deactivateTarget = null"
    />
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

/* Tôn trọng cài đặt giảm chuyển động của người dùng */
@media (prefers-reduced-motion: reduce) {
  .anim-fade-up,
  .anim-float {
    animation: none;
  }
}
</style>
