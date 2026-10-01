<script setup lang="ts">
/**
 * PricingTestView — Mockup trang bảng giá candidate (static, hard-code data,
 * không gọi API). Route test: /candidate/pricingTest.
 *
 * Styling: Tailwind utility + 1 khối scoped style nhỏ chỉ chứa keyframes
 * (fade-up, float), transition giá và prefers-reduced-motion.
 * Responsive mobile-first — đảo chiều so với media query max-width của mockup:
 *   base       = ≤480px
 *   min-[481px]  = 481–800px
 *   min-[801px]  = 801–1050px
 *   min-[1051px] = desktop (giá trị gốc của mockup)
 */
import { ref, type Component } from 'vue'
import { CircleCheck, Crown, Gem, Gift } from 'lucide-vue-next'

type BillingPeriod = 'monthly' | 'yearly'
type PlanId = 'free' | 'premium' | 'pro'

interface PlanFeature {
  label: string
  value: string
}

interface Plan {
  id: string
  icon: Component
  name: string
  description: string
  /** Giá hiển thị theo chu kỳ thanh toán (format sẵn, mockup không xử lý số). */
  prices: Record<BillingPeriod, string>
  features: PlanFeature[]
  featured: boolean
  buttonVariant: 'outline' | 'primary'
}

const PERIOD_LABEL: Record<BillingPeriod, string> = {
  monthly: '/ tháng',
  yearly: '/ năm',
}

const period = ref<BillingPeriod>('monthly')

/**
 * TEST ONLY — gói đang "sử dụng" để preview trạng thái nút CTA
 * (null = chưa chọn gói nào). Mockup only, không có trong design.
 */
const currentPlan = ref<PlanId | null>(null)

/** Lựa chọn của panel test góc dưới. */
const TEST_OPTIONS: { id: PlanId | null; label: string }[] = [
  { id: null, label: 'Không' },
  { id: 'free', label: 'Free' },
  { id: 'premium', label: 'Premium' },
  { id: 'pro', label: 'Pro' },
]

/** Nền icon theo plan (mockup: free/premium/pro mỗi gói 1 màu). */
const ICON_CLASS: Record<string, string> = {
  free: 'bg-[#eff6ff] shadow-[0_3px_8px_rgba(23,104,204,0.10)]',
  premium: 'bg-[#e0f2fe] shadow-[0_3px_8px_rgba(23,104,204,0.12)]',
  pro: 'bg-[#eef2ff] shadow-[0_3px_8px_rgba(23,104,204,0.10)]',
}

/**
 * Style nút CTA theo variant — card giữa (primary) nổi hơn 2 card bên.
 * Hover lift đặt ở đây (không để static class) để state "Đang sử dụng"
 * không phải hover nhấc nút — tránh xung đột 2 rule cùng property.
 */
const BUTTON_CLASS = {
  outline:
    'cursor-pointer bg-white border-[1.5px] border-[#0d6ee8] text-[#075bc9] hover:bg-[#f5f9ff] hover:-translate-y-px',
  primary:
    'cursor-pointer bg-blue-700 from-[#0d6ee8] to-[#075bc9] border-[1.5px] border-[#075bc9] text-white shadow-[0_4px_10px_rgba(7,91,201,0.16)] hover:shadow-[0_6px_14px_rgba(7,91,201,0.22)] hover:-translate-y-px',
} as const

/** State nút khi gói đang sử dụng — xanh nhạt brand (chuẩn SaaS):
 * bg blue-50 #EFF6FF / border blue-200 #BFDBFE / text blue-600 #2563EB.
 * Nhận diện rõ "đang trong hệ" mà không nhầm là nút bấm được. */
const CURRENT_CLASS =
  'cursor-not-allowed border-[1.5px] border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB]'

// TODO(mockup): card "Free plan" trong mockup gốc hiển thị mặc định "0 vn₫"
// nhưng data-monthly lại là "99.000 ₫" (leak từ template gói trả phí).
// Đang giữ theo data-* gốc — sửa giá trị tại đây nếu muốn.
const plans: Plan[] = [
  {
    id: 'free',
    icon: Gift,
    name: 'Free plan',
    description:
      'Phù hợp với người mới bắt đầu tìm việc, cung cấp các công cụ cần thiết để hỗ trợ quá trình ứng tuyển và cải thiện CV.',
    prices: { monthly: '99.000 vnđ', yearly: '990.000 vnđ' },
    features: [
      { label: 'Ứng tuyển:', value: '20 lượt' },
      { label: 'Phân tích CV:', value: '5 lượt' },
      { label: 'Chấm điểm CV bằng AI:', value: '10 lượt' },
    ],
    featured: false,
    buttonVariant: 'outline',
  },
  {
    id: 'premium',
    icon: Gem,
    name: 'Premium plan',
    description:
      'Phù hợp với người tìm việc thường xuyên, hỗ trợ bạn sử dụng các công cụ ứng tuyển và tối ưu CV hiệu quả hơn.',
    prices: { monthly: '199.000 vnđ', yearly: '1.990.000 vnđ' },
    features: [
      { label: 'Ứng tuyển:', value: '20 lượt' },
      { label: 'Phân tích CV:', value: '5 lượt' },
      { label: 'Chấm điểm CV bằng AI:', value: '10 lượt' },
    ],
    featured: true,
    buttonVariant: 'primary',
  },
  {
    id: 'pro',
    icon: Crown,
    name: 'Professional plan',
    description:
      'Phù hợp với người đang tích cực tìm việc và cần sử dụng thường xuyên các công cụ hỗ trợ ứng tuyển và phân tích CV.',
    prices: { monthly: '399.000 vnđ', yearly: '3.990.000 vnđ' },
    features: [
      { label: 'Ứng tuyển:', value: '20 lượt' },
      { label: 'Phân tích CV:', value: '5 lượt' },
      { label: 'Chấm điểm CV bằng AI:', value: '10 lượt' },
    ],
    featured: false,
    buttonVariant: 'outline',
  },
]

/**
 * Decorative panels 2 bên vùng blue — 3 lớp mỗi bên, càng sâu càng mờ.
 * Class giữ dạng literal để Tailwind JIT scan được.
 */
const DECOR_LEFT = [
  'left-0 top-[150px] w-[138px] h-[306px] rounded-r-[22px] [animation-delay:-1.2s]',
  'left-0 top-[190px] w-[205px] h-[270px] rounded-r-[22px] opacity-[0.82] [animation-delay:-2.6s]',
  'left-0 top-[230px] w-[270px] h-[235px] rounded-r-[22px] opacity-[0.65] [animation-delay:-4s]',
] as const

const DECOR_RIGHT = [
  'right-0 top-[150px] w-[138px] h-[306px] rounded-l-[22px] [animation-delay:-1.9s]',
  'right-0 top-[190px] w-[205px] h-[270px] rounded-l-[22px] opacity-[0.82] [animation-delay:-3.3s]',
  'right-0 top-[230px] w-[270px] h-[235px] rounded-l-[22px] opacity-[0.65] [animation-delay:-4.7s]',
] as const
</script>

<template>
  <!-- Gốc là style của <body> trong mockup — ẩn scrollbar, trang vẫn cuộn được -->
  <div
    class="font-poppins h-auto min-h-screen overflow-visible flex items-start justify-center p-3 bg-white text-[#17243a] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden min-[801px]:p-5 min-[1051px]:h-screen min-[1051px]:overflow-hidden min-[1051px]:items-center min-[1051px]:p-[clamp(16px,4vh,40px)]"
  >
    <!-- Hero: nền trắng, ::before tạo dải blue chỉ chiếm phần trên -->
    <section
      class="anim-fade-up relative h-auto max-h-none flex flex-col bg-white rounded-[14px] overflow-hidden p-[36px_16px_24px] before:content-[''] before:absolute before:inset-x-0 before:top-0 before:h-[42%] before:bg-[linear-gradient(180deg,#0758c8_0%,#1768d2_55%,#4b83cf_100%)] before:rounded-t-[20px] min-[801px]:p-[40px_24px_30px] min-[1051px]:h-full min-[1051px]:max-h-[1000px] min-[1051px]:rounded-[20px] min-[1051px]:p-[clamp(22px,4.6vh,44px)_clamp(24px,5vh,50px)_clamp(18px,3.5vh,34px)] min-[1051px]:before:h-[58%]"
    >
      <!-- Decorative background — chỉ nằm trong vùng blue phía trên -->
      <div
        class="absolute inset-x-0 top-0 h-[42%] overflow-hidden pointer-events-none z-[1] min-[1051px]:h-[58%]"
      >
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

      <div class="relative z-[5] flex-1 min-h-0 flex flex-col">
        <!-- Heading -->
        <div class="text-center text-white max-w-[850px] mx-auto">
          <h1
            class="text-[22px] leading-[1.2] font-semibold tracking-[-1px] mb-3 min-[481px]:text-[26px] min-[801px]:text-[30px] min-[1051px]:text-[clamp(23px,3.6vh,32px)]"
          >
            Bảng giá đơn giản, phù hợp với bạn
          </h1>

          <p
            class="max-w-[720px] mx-auto text-[13px] leading-[1.55] text-white/90 min-[481px]:text-sm min-[1051px]:text-[clamp(13px,1.8vh,16px)]"
          >
            Lựa chọn gói phù hợp với nhu cầu tìm việc của bạn. Tận dụng các công cụ
            hỗ trợ ứng tuyển và tối ưu CV để nâng cao hiệu quả tìm kiếm việc làm.
          </p>
        </div>

        <!-- Billing toggle -->
        <div
          class="w-full max-w-[280px] h-[54px] mx-auto mt-[clamp(16px,3vh,28px)] p-[5px] flex items-center bg-white rounded-2xl shadow-[0_5px_20px_rgba(0,0,0,0.08)] min-[481px]:w-[280px] min-[1051px]:w-[320px]"
        >
          <!-- Màu nền/chữ/shadow đặt 100% trong ternary — KHÔNG để class màu
               ở static class, tránh 2 rule cùng specificity nhau mà thứ tự
               stylesheet quyết định (JIT append có thể đảo thứ tự → class
               bị đè, đã gặp thực tế trên dev server chạy dài). -->
          <button
            type="button"
            class="flex-1 h-[44px] border-0 rounded-2xl text-sm font-medium cursor-pointer transition-[background,color,transform] duration-200 active:scale-[0.97]"
            :class="
              period === 'monthly'
                ? 'bg-[#075bc9] text-white shadow-[0_3px_10px_rgba(7,90,201,0.25)]'
                : 'bg-transparent text-[#17243a]'
            "
            @click="period = 'monthly'"
          >
            Hàng tháng
          </button>

          <button
            type="button"
            class="flex-1 h-[44px] border-0 rounded-2xl text-sm font-medium cursor-pointer transition-[background,color,transform] duration-200 active:scale-[0.97]"
            :class="
              period === 'yearly'
                ? 'bg-[#075bc9] text-white shadow-[0_3px_10px_rgba(7,90,201,0.25)]'
                : 'bg-transparent text-[#17243a]'
            "
            @click="period = 'yearly'"
          >
            Hàng năm
          </button>
        </div>

        <!-- Pricing cards -->
        <div
          class="relative z-10 grid grid-cols-1 gap-4 max-w-[480px] flex-none mx-auto mt-12 min-[1051px]:grid-cols-3 min-[1051px]:gap-5 min-[1051px]:max-w-[1040px] min-[1051px]:mt-[clamp(24px,5vh,48px)]"
        >
          <article
            v-for="(plan, i) in plans"
            :key="plan.id"
            class="anim-fade-up group relative flex flex-col bg-white rounded-xl border border-[#1e4678]/[0.07] p-[20px_18px] transition-transform duration-300 ease-out hover:-translate-y-0.5 min-[481px]:p-[22px_20px] min-[1051px]:p-[clamp(18px,2.4vh,24px)_clamp(18px,2.4vh,24px)_clamp(14px,2vh,20px)]"
            :style="{ animationDelay: `${120 + i * 90}ms` }"
            :class="
              plan.featured
                ? 'shadow-[0_10px_28px_rgba(25,65,110,0.16)]'
                : 'shadow-[0_8px_24px_rgba(30,60,100,0.10)]'
            "
          >
            <div class="flex items-center gap-3 mb-5">
              <div
                class="w-10 h-10 shrink-0 flex items-center justify-center rounded-full text-[#075bc9] transition-transform duration-300 group-hover:scale-105"
                :class="ICON_CLASS[plan.id]"
              >
                <component :is="plan.icon" class="h-5 w-5" />
              </div>

              <h2
                class="text-[17px] leading-[1.2] font-semibold text-[#17243a] min-[481px]:text-[19px]"
              >
                {{ plan.name }}
              </h2>
            </div>

            <div class="flex items-baseline gap-2 mb-2.5">
              <span
                class="text-[23px] leading-none font-[650] tracking-[-0.6px] text-[#17243a] min-[481px]:text-[26px]"
              >
                <Transition name="price" mode="out-in">
                  <span :key="period" class="block">
                    {{ plan.prices[period] }}
                  </span>
                </Transition>
              </span>

              <Transition name="price" mode="out-in">
                <span :key="period" class="text-xs text-[#536a8d] font-medium">
                  {{ PERIOD_LABEL[period] }}
                </span>
              </Transition>
            </div>

            <p
              class="min-h-[clamp(48px,9vh,82px)] text-[13.5px] leading-[1.55] text-[#536a8d] mb-[18px]"
            >
              {{ plan.description }}
            </p>

            <ul
              class="list-none flex flex-col gap-[13px] mb-[clamp(14px,2.6vh,24px)]"
            >
              <li
                v-for="feature in plan.features"
                :key="feature.label"
                class="flex items-center gap-2.5 text-[13.5px] leading-[1.35] text-[#3d5578]"
              >
                <span
                  class="w-[17px] h-[17px] shrink-0 flex items-center justify-center rounded-full bg-[#1268dc] text-white text-[10px] font-bold"
                >
                  ✓
                </span>

                <span>
                  {{ feature.label }}
                  <strong class="font-semibold text-[#263a5b]">
                    {{ feature.value }}
                  </strong>
                </span>
              </li>
            </ul>

            <button
              type="button"
              :disabled="plan.id === currentPlan"
              class="w-full h-[46px] mt-auto rounded-2xl text-[13.5px] font-semibold transition-[transform,background-color,box-shadow] duration-200"
              :class="
                plan.id === currentPlan
                  ? CURRENT_CLASS
                  : BUTTON_CLASS[plan.buttonVariant]
              "
            >
              <span
                v-if="plan.id === currentPlan"
                class="inline-flex items-center gap-1.5"
              >
                <CircleCheck class="h-4 w-4" />
                Gói hiện tại
              </span>
              <template v-else>Bắt đầu ngay</template>
            </button>
          </article>
        </div>
      </div>
    </section>

    <!-- TEST ONLY — panel chọn "gói đang sử dụng" để preview trạng thái nút
         CTA. Fixed góc dưới-phải, không chiếm layout. Xoá khi integrate. -->
    <div
      class="anim-fade-up fixed right-4 bottom-4 z-50 rounded-xl border border-slate-200 bg-white p-3 shadow-[0_8px_24px_rgba(30,60,100,0.15)]"
      :style="{ animationDelay: '400ms' }"
    >
      <p class="mb-2 text-xs font-semibold text-slate-500">
        TEST — Gói đang sử dụng
      </p>

      <div class="flex gap-1.5">
        <button
          v-for="opt in TEST_OPTIONS"
          :key="opt.label"
          type="button"
          class="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150"
          :class="
            currentPlan === opt.id
              ? 'border-[#075bc9] bg-[#075bc9] text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          "
          @click="currentPlan = currentPlan === opt.id ? null : opt.id"
        >
          {{ opt.label }}
        </button>
      </div>
    </div>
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

/* Chuyển cảnh giá khi đổi monthly/yearly */
.price-enter-active,
.price-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.price-enter-from {
  opacity: 0;
  transform: translateY(-6px);
}

.price-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

/* Tôn trọng cài đặt giảm chuyển động của người dùng */
@media (prefers-reduced-motion: reduce) {
  .anim-fade-up,
  .anim-float {
    animation: none;
  }

  .price-enter-active,
  .price-leave-active {
    transition: none;
  }
}
</style>
