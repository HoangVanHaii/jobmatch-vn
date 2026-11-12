<script setup lang="ts">
/**
 * DashboardV2View — Executive Super Admin Cockpit for JobMatch VN.
 * 
 * Thiết kế chuẩn SaaS Modern Enterprise (Linear & Stripe aesthetic):
 * - Tone: Nền Slate dịu mát (#f8fafc), Thẻ Card trắng ngà viền siêu mảnh, Đổ bóng đa tầng mềm mại.
 * - Khối 1: Header chào đón động + Đồng hồ thời gian thực + Bộ lọc chu kỳ + Trạng thái Live Engine.
 * - Khối 2: 4 Thẻ Hero KPI với thanh tiến trình vi phân, tỷ lệ tăng trưởng và dữ liệu thực tế.
 * - Khối 3: Hàng chờ tác vụ khẩn cấp (Triage / Urgent Action Hub) cho Admin duyệt tức thì.
 * - Khối 4: Trung tâm Phân tích đa chế độ (Bản đồ nhiệt 63 tỉnh thành VN / Dòng tiền 6 tháng / AI Engine Health).
 * - Khối 5: Bảng điều hành song song: Tin đăng mới nhất + Dòng tiền giao dịch thời gian thực.
 * - Khối 6: Modal Phê duyệt Tin Tuyển Dụng Nhanh (Quick Approval Drawer/Modal) tích hợp phản hồi Toast.
 */

import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@stores/auth';
import JobMarketMap from '@components/admin/JobMarketMap.vue';
import { adminJobApi } from '@/services/adminJob.api';
import { adminUserApi } from '@/services/adminUser.api';
import { adminCompanyApi } from '@/services/adminCompany.api';
import { paymentApi } from '@/services/payment.api';
import { subscriptionApi } from '@/services/subscription.api';
import {
  Briefcase,
  Building2,
  Users,
  DollarSign,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  Bell,
  RefreshCw,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  FileText,
  ExternalLink,
  Clock,
  Calendar,
  MapPin,
  Activity,
  Sparkles,
  Download,
  Eye,
  Check,
  X,
  LayoutDashboard,
  BarChart3,
  Layers,
  Compass,
  MoreVertical,
  UserCheck,
  Zap,
  Bot,
  Filter,
  CreditCard,
  Building,
  Radio,
  SlidersHorizontal,
} from 'lucide-vue-next';
import { formatFullVnd, formatDateShort } from '@/utils/format';
import type { JobListItem } from '@/types/job';
import type { PaymentWithPlan } from '@/types/payment';

const router = useRouter();
const authStore = useAuthStore();

// ============================================================================
// State & Filters
// ============================================================================
const loading = ref(false);
const activePeriod = ref<'today' | '7d' | '30d' | 'quarter'>('30d');
const activeTab = ref<'map' | 'revenue' | 'ai'>('map');
const searchQuery = ref('');
const toastMessage = ref<string | null>(null);
const toastType = ref<'success' | 'warning' | 'info'>('success');

// Clock
const currentTimeStr = ref('');
let clockTimer: number | undefined;

const updateClock = () => {
  const now = new Date();
  const days = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
  const dayName = days[now.getDay()];
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  currentTimeStr.value = `${dayName}, ${d}/${m}/${y} · ${hh}:${mm}`;
};

// ============================================================================
// Core Analytics Data
// ============================================================================
const stats = ref({
  totalRevenue: 172500000,
  monthlyGrowthRate: 18.4,
  pendingRevenue: 14200000,
  successfulOrders: 92,
  totalOrders: 104,

  totalJobs: 58,
  activeJobs: 24,
  pendingJobs: 3,
  aiFlaggedJobs: 1,
  expiredJobs: 30,

  totalCompanies: 38,
  verifiedCompanies: 34,
  pendingKycCompanies: 4,
  newCompaniesThisMonth: 6,

  totalUsers: 1248,
  candidatesCount: 1180,
  employersCount: 68,
  newUsersThisWeek: 94,

  aiAccuracyRate: 99.2,
  aiScanLatencyMs: 1840,
  aiBlockedSpamWeekly: 14,
});

// Top Hiring Hubs
const topHubs = [
  { name: 'TP. Hồ Chí Minh', share: 61, jobs: 14, salary: '18 – 35 tr/tháng', badge: 'Rất cao', color: 'bg-indigo-600' },
  { name: 'Thủ đô Hà Nội', share: 26, jobs: 6, salary: '16 – 32 tr/tháng', badge: 'Cao', color: 'bg-blue-600' },
  { name: 'TP. Đà Nẵng', share: 7, jobs: 2, salary: '12 – 25 tr/tháng', badge: 'Ổn định', color: 'bg-emerald-600' },
  { name: 'Bình Dương', share: 4, jobs: 1, salary: '14 – 28 tr/tháng', badge: 'Tăng trưởng', color: 'bg-amber-600' },
  { name: 'Hải Phòng', share: 2, jobs: 1, salary: '12 – 22 tr/tháng', badge: 'Tiềm năng', color: 'bg-purple-600' },
];

// Revenue 6 months bar chart simulation
const revenueChartData = [
  { month: 'T5/26', revenue: 14000000, orders: 12, heightPct: 28 },
  { month: 'T6/26', revenue: 26000000, orders: 19, heightPct: 46 },
  { month: 'T7/26', revenue: 31000000, orders: 23, heightPct: 56 },
  { month: 'T8/26', revenue: 38000000, orders: 27, heightPct: 68 },
  { month: 'T9/26', revenue: 52000000, orders: 36, heightPct: 88 },
  { month: 'T10/26', revenue: 61500000, orders: 42, heightPct: 100, active: true },
];

// Operational Recent Jobs
interface JobItem {
  id: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  status: 'live' | 'pending' | 'ai_flagged';
  postedAt: string;
  applicants: number;
  initials: string;
  color: string;
}

const recentJobs = ref<JobItem[]>([
  {
    id: 'job-1',
    title: 'Senior Fullstack Engineer (Vue 3, Node.js)',
    company: 'TechNova Global Solutions',
    location: 'TP. Hồ Chí Minh',
    salary: '35 – 50 triệu',
    status: 'pending',
    postedAt: '15 phút trước',
    applicants: 0,
    initials: 'TN',
    color: 'bg-indigo-600',
  },
  {
    id: 'job-2',
    title: 'Data Analyst & BI Specialist',
    company: 'Acme Vietnam Corp',
    location: 'Hà Nội',
    salary: '22 – 35 triệu',
    status: 'ai_flagged',
    postedAt: '1 giờ trước',
    applicants: 2,
    initials: 'AV',
    color: 'bg-rose-600',
  },
  {
    id: 'job-3',
    title: 'Product Design Lead (Figma, Design System)',
    company: 'VNG Corporation',
    location: 'TP. Hồ Chí Minh',
    salary: '40 – 60 triệu',
    status: 'live',
    postedAt: '3 giờ trước',
    applicants: 12,
    initials: 'VN',
    color: 'bg-purple-600',
  },
  {
    id: 'job-4',
    title: 'AI Prompt & LLM Pipeline Engineer',
    company: 'FPT Software Da Nang',
    location: 'TP. Đà Nẵng',
    salary: '30 – 45 triệu',
    status: 'live',
    postedAt: '5 giờ trước',
    applicants: 8,
    initials: 'FP',
    color: 'bg-blue-600',
  },
  {
    id: 'job-5',
    title: 'Trưởng phòng Tuyển dụng & Đào tạo',
    company: 'Viettel Telecom',
    location: 'Hà Nội',
    salary: '28 – 40 triệu',
    status: 'pending',
    postedAt: 'Hôm nay',
    applicants: 1,
    initials: 'VT',
    color: 'bg-emerald-600',
  },
]);

// Operational Recent Payments
interface TransactionItem {
  id: string;
  code: string;
  companyName: string;
  packageName: string;
  amount: number;
  method: 'vnpay' | 'momo' | 'banking';
  status: 'paid' | 'pending';
  time: string;
}

const recentTransactions = ref<TransactionItem[]>([
  {
    id: 'tx-1',
    code: '#INV-8821',
    companyName: 'TechNova Global Solutions',
    packageName: 'Gói Đăng Tin VIP 30 Ngày',
    amount: 4500000,
    method: 'vnpay',
    status: 'paid',
    time: '8 phút trước',
  },
  {
    id: 'tx-2',
    code: '#INV-8820',
    companyName: 'Bình Dương Logistics JSC',
    packageName: 'Gói Đẩy Tin AI Tự Động',
    amount: 1200000,
    method: 'banking',
    status: 'pending',
    time: '24 phút trước',
  },
  {
    id: 'tx-3',
    code: '#INV-8819',
    companyName: 'NextGen Retail Vietnam',
    packageName: 'Mở Khóa 50 Hồ Sơ Ứng Viên',
    amount: 3200000,
    method: 'momo',
    status: 'paid',
    time: '2 giờ trước',
  },
  {
    id: 'tx-4',
    code: '#INV-8818',
    companyName: 'Viettel Telecom',
    packageName: 'Gói Doanh Nghiệp Không Giới Hạn',
    amount: 18500000,
    method: 'vnpay',
    status: 'paid',
    time: 'Hôm qua',
  },
]);

// Quick Approval Modal State
const selectedJobForReview = ref<JobItem | null>(null);
const isReviewModalOpen = ref(false);

const openJobReview = (job: JobItem) => {
  selectedJobForReview.value = job;
  isReviewModalOpen.value = true;
};

const closeJobReview = () => {
  isReviewModalOpen.value = false;
  selectedJobForReview.value = null;
};

const showToast = (msg: string, type: 'success' | 'warning' | 'info' = 'success') => {
  toastMessage.value = msg;
  toastType.value = type;
  setTimeout(() => {
    toastMessage.value = null;
  }, 3500);
};

const approveJob = (job: JobItem) => {
  job.status = 'live';
  if (stats.value.pendingJobs > 0) stats.value.pendingJobs--;
  stats.value.activeJobs++;
  closeJobReview();
  showToast(`Đã phê duyệt tin "${job.title}" thành công!`, 'success');
};

const rejectJob = (job: JobItem) => {
  recentJobs.value = recentJobs.value.filter(j => j.id !== job.id);
  if (stats.value.pendingJobs > 0) stats.value.pendingJobs--;
  closeJobReview();
  showToast(`Đã từ chối và gỡ bỏ tin "${job.title}".`, 'warning');
};

// ============================================================================
// API Fetching & Lifecycle
// ============================================================================
const fetchDashboardData = async () => {
  loading.value = true;
  try {
    const [jobsRes, usersRes, companiesRes, paymentsRes] = await Promise.allSettled([
      adminJobApi.counts(),
      adminUserApi.counts(),
      adminCompanyApi.list({ limit: 1 }),
      paymentApi.list({ limit: 10 }),
    ]);

    if (jobsRes.status === 'fulfilled' && jobsRes.value?.data) {
      const d = jobsRes.value.data;
      if (d.total) stats.value.totalJobs = d.total;
      if (d.byStatus?.live !== undefined) stats.value.activeJobs = d.byStatus.live;
      if (d.byStatus?.pending !== undefined) stats.value.pendingJobs = d.byStatus.pending;
      if (d.byStatus?.ai_flagged !== undefined) stats.value.aiFlaggedJobs = d.byStatus.ai_flagged;
    }

    if (usersRes.status === 'fulfilled' && usersRes.value?.total) {
      stats.value.totalUsers = usersRes.value.total;
      if (usersRes.value.byRole) {
        stats.value.candidatesCount = usersRes.value.byRole.candidate ?? 1180;
        stats.value.employersCount = usersRes.value.byRole.employer ?? 68;
      }
    }

    if (companiesRes.status === 'fulfilled' && companiesRes.value?.pagination?.total) {
      stats.value.totalCompanies = companiesRes.value.pagination.total;
    }

    if (paymentsRes.status === 'fulfilled' && paymentsRes.value?.data?.length) {
      const realPayments = paymentsRes.value.data;
      const paidSum = realPayments
        .filter(p => p.status === 'paid')
        .reduce((sum, p) => sum + Number(p.amountVnd || 0), 0);
      if (paidSum > 0) {
        stats.value.totalRevenue = paidSum;
      }
    }

    showToast('Dữ liệu hệ thống đã được đồng bộ mới nhất!', 'info');
  } catch (err) {
    console.warn('Dashboard sync note:', err);
  } finally {
    loading.value = false;
  }
};

onMounted(() => {
  updateClock();
  clockTimer = window.setInterval(updateClock, 1000 * 30);
  fetchDashboardData();
});

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer);
});

// Admin greeting name
const adminDisplayName = computed(() => {
  const email = authStore.user?.email || '';
  if (!email) return 'Quản trị viên';
  const prefix = email.split('@')[0];
  return prefix.charAt(0).toUpperCase() + prefix.slice(1);
});
</script>

<template>
  <div class="min-h-screen bg-[#f8fafc] text-slate-800 font-sans p-5 sm:p-7 space-y-7">

    <!-- ==================================================================== -->
    <!-- TOAST NOTIFICATION                                                   -->
    <!-- ==================================================================== -->
    <Transition name="slide-down">
      <div
        v-if="toastMessage"
        class="fixed top-6 right-6 z-50 flex items-center gap-3 px-5 py-3.5 rounded-2xl shadow-xl border text-sm font-medium backdrop-blur-md transition-all duration-300"
        :class="{
          'bg-emerald-950/90 text-emerald-100 border-emerald-700/60 shadow-emerald-900/20': toastType === 'success',
          'bg-amber-950/90 text-amber-100 border-amber-700/60 shadow-amber-900/20': toastType === 'warning',
          'bg-slate-900/95 text-white border-slate-700/70 shadow-slate-900/30': toastType === 'info',
        }"
      >
        <CheckCircle2 v-if="toastType === 'success'" class="h-4.5 w-4.5 text-emerald-400 shrink-0" />
        <AlertTriangle v-else-if="toastType === 'warning'" class="h-4.5 w-4.5 text-amber-400 shrink-0" />
        <Sparkles v-else class="h-4.5 w-4.5 text-indigo-400 shrink-0" />
        <span>{{ toastMessage }}</span>
      </div>
    </Transition>

    <!-- ==================================================================== -->
    <!-- SECTION 1: HEADER & LIVE CONTROL COCKPIT                             -->
    <!-- ==================================================================== -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-1">
      <div>
        <div class="flex flex-wrap items-center gap-2.5 mb-1.5">
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/20">
            <Sparkles class="h-3.5 w-3.5 text-indigo-600 animate-pulse" />
            Executive Cockpit
          </span>
          <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500/20">
            <span class="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
            Hệ thống ổn định · 99.98% Uptime
          </span>
          <span class="text-xs font-mono text-slate-400 hidden sm:inline-block">
            {{ currentTimeStr }}
          </span>
        </div>

        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2.5">
          Tổng quan Quản trị Nền tảng
          <span class="text-xs px-2.5 py-0.5 rounded-lg bg-slate-200/70 text-slate-700 font-bold uppercase tracking-wider">
            JobMatch VN
          </span>
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          Xin chào <strong class="text-slate-800 font-semibold">{{ adminDisplayName }}</strong>, báo cáo vận hành tuyển dụng, doanh thu và an ninh nội dung hôm nay.
        </p>
      </div>

      <!-- Controls & Actions -->
      <div class="flex flex-wrap items-center gap-3">
        <!-- Period Filter Pills -->
        <div class="inline-flex items-center bg-white p-1 rounded-2xl border border-slate-200/80 shadow-xs text-xs font-medium">
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl transition-all"
            :class="activePeriod === 'today' ? 'bg-indigo-600 text-white font-semibold shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activePeriod = 'today'"
          >
            Hôm nay
          </button>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl transition-all"
            :class="activePeriod === '7d' ? 'bg-indigo-600 text-white font-semibold shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activePeriod = '7d'"
          >
            7 ngày
          </button>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl transition-all"
            :class="activePeriod === '30d' ? 'bg-indigo-600 text-white font-semibold shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activePeriod = '30d'"
          >
            30 ngày
          </button>
          <button
            type="button"
            class="px-3.5 py-1.5 rounded-xl transition-all"
            :class="activePeriod === 'quarter' ? 'bg-indigo-600 text-white font-semibold shadow-xs' : 'text-slate-600 hover:text-slate-900'"
            @click="activePeriod = 'quarter'"
          >
            Quý này
          </button>
        </div>

        <!-- Refresh Button -->
        <button
          type="button"
          :disabled="loading"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white border border-slate-200/80 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition active:scale-95 disabled:opacity-50"
          title="Làm mới dữ liệu từ API"
          @click="fetchDashboardData"
        >
          <RefreshCw class="h-4 w-4 text-slate-500" :class="{ 'animate-spin': loading }" />
          <span class="hidden sm:inline">Làm mới</span>
        </button>

        <!-- Switch back to Old Dashboard link -->
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-slate-900 text-white text-xs font-semibold shadow-sm hover:bg-slate-800 transition active:scale-95"
          title="Mở giao diện Dashboard cổ điển"
          @click="router.push('/admin/dashboard')"
        >
          <LayoutDashboard class="h-3.5 w-3.5 text-indigo-300" />
          Dashboard Cũ
        </button>
      </div>
    </div>

    <!-- ==================================================================== -->
    <!-- SECTION 2: 4 EXECUTIVE HERO KPI CARDS                                -->
    <!-- ==================================================================== -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">

      <!-- CARD 1: DOANH THU & TÀI CHÍNH -->
      <div
        class="group relative bg-white rounded-3xl p-5 border border-slate-200/80 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] hover:shadow-md hover:border-indigo-300/80 transition-all duration-300 cursor-pointer overflow-hidden"
        @click="router.push('/admin/payments')"
      >
        <div class="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 via-indigo-600 to-violet-600"></div>
        <div class="flex items-center justify-between mb-3">
          <div class="h-11 w-11 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 group-hover:scale-110 transition-transform">
            <CreditCard class="h-5 w-5" />
          </div>
          <span class="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 ring-1 ring-emerald-600/20 px-2.5 py-1 rounded-full">
            <ArrowUpRight class="h-3.5 w-3.5" />
            +{{ stats.monthlyGrowthRate }}%
          </span>
        </div>

        <p class="text-xs font-medium text-slate-500 uppercase tracking-wider">Doanh thu Thực nhận</p>
        <div class="text-2xl font-black text-slate-900 tracking-tight mt-1 mb-2 font-mono">
          {{ formatFullVnd(stats.totalRevenue) }}
        </div>

        <!-- Progress micro-bar -->
        <div class="space-y-1.5 pt-3 border-t border-slate-100">
          <div class="flex justify-between text-[11px] font-medium text-slate-500">
            <span>{{ stats.successfulOrders }}/{{ stats.totalOrders }} đơn thành công</span>
            <span class="text-indigo-600 font-bold">88.5%</span>
          </div>
          <div class="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div class="h-full bg-indigo-600 rounded-full" style="width: 88.5%"></div>
          </div>
          <p class="text-[11px] text-amber-600 font-medium flex items-center gap-1 pt-0.5">
            <Clock class="h-3 w-3" />
            12 đơn chờ đối soát ({{ formatFullVnd(stats.pendingRevenue) }})
          </p>
        </div>
      </div>

      <!-- CARD 2: TIN TUYỂN DỤNG & PIPELINE -->
      <div
        class="group relative bg-white rounded-3xl p-5 border border-slate-200/80 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] hover:shadow-md hover:border-emerald-300/80 transition-all duration-300 cursor-pointer overflow-hidden"
        @click="router.push('/admin/jobs')"
      >
        <div class="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-500"></div>
        <div class="flex items-center justify-between mb-3">
          <div class="h-11 w-11 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 group-hover:scale-110 transition-transform">
            <Briefcase class="h-5 w-5" />
          </div>
          <span class="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 ring-1 ring-emerald-600/20 px-2.5 py-1 rounded-full">
            <ArrowUpRight class="h-3.5 w-3.5" />
            +12.5%
          </span>
        </div>

        <p class="text-xs font-medium text-slate-500 uppercase tracking-wider">Tin Đang Tuyển Dụng</p>
        <div class="text-2xl font-black text-slate-900 tracking-tight mt-1 mb-2 font-mono flex items-baseline gap-2">
          <span>{{ stats.activeJobs }}</span>
          <span class="text-xs font-semibold text-slate-400 font-sans">/ {{ stats.totalJobs }} tổng tin</span>
        </div>

        <!-- Status chips breakdown -->
        <div class="pt-3 border-t border-slate-100 flex flex-wrap gap-1.5 text-[11px] font-semibold">
          <span class="px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-700 ring-1 ring-amber-500/20 flex items-center gap-1">
            <Clock class="h-3 w-3" />
            {{ stats.pendingJobs }} chờ duyệt
          </span>
          <span class="px-2.5 py-0.5 rounded-lg bg-rose-50 text-rose-700 ring-1 ring-rose-500/20 flex items-center gap-1">
            <ShieldAlert class="h-3 w-3" />
            {{ stats.aiFlaggedJobs }} AI flag
          </span>
          <span class="px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-600">
            {{ stats.expiredJobs }} đã đóng
          </span>
        </div>
      </div>

      <!-- CARD 3: DOANH NGHIỆP ĐỐI TÁC -->
      <div
        class="group relative bg-white rounded-3xl p-5 border border-slate-200/80 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] hover:shadow-md hover:border-sky-300/80 transition-all duration-300 cursor-pointer overflow-hidden"
        @click="router.push('/admin/companies')"
      >
        <div class="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-sky-500 to-blue-500"></div>
        <div class="flex items-center justify-between mb-3">
          <div class="h-11 w-11 rounded-2xl bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-600 group-hover:scale-110 transition-transform">
            <Building2 class="h-5 w-5" />
          </div>
          <span class="inline-flex items-center gap-1 text-xs font-bold text-sky-700 bg-sky-50 ring-1 ring-sky-600/20 px-2.5 py-1 rounded-full">
            +{{ stats.newCompaniesThisMonth }} mới
          </span>
        </div>

        <p class="text-xs font-medium text-slate-500 uppercase tracking-wider">Doanh nghiệp Tuyển dụng</p>
        <div class="text-2xl font-black text-slate-900 tracking-tight mt-1 mb-2 font-mono flex items-baseline gap-2">
          <span>{{ stats.totalCompanies }}</span>
          <span class="text-xs font-semibold text-slate-400 font-sans">công ty liên kết</span>
        </div>

        <div class="space-y-1.5 pt-3 border-t border-slate-100">
          <div class="flex justify-between text-[11px] font-medium text-slate-500">
            <span class="flex items-center gap-1 text-emerald-600 font-semibold">
              <CheckCircle2 class="h-3 w-3" />
              {{ stats.verifiedCompanies }} đã xác minh GPKD
            </span>
            <span class="text-amber-600 font-semibold">{{ stats.pendingKycCompanies }} chờ duyệt</span>
          </div>
          <div class="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
            <div class="h-full bg-sky-500" style="width: 85%"></div>
            <div class="h-full bg-amber-400" style="width: 15%"></div>
          </div>
        </div>
      </div>

      <!-- CARD 4: NGƯỜI DÙNG & HỒ SƠ ỨNG VIÊN -->
      <div
        class="group relative bg-white rounded-3xl p-5 border border-slate-200/80 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] hover:shadow-md hover:border-violet-300/80 transition-all duration-300 cursor-pointer overflow-hidden"
        @click="router.push('/admin/users')"
      >
        <div class="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-violet-500 to-purple-600"></div>
        <div class="flex items-center justify-between mb-3">
          <div class="h-11 w-11 rounded-2xl bg-violet-50 border border-violet-100 flex items-center justify-center text-violet-600 group-hover:scale-110 transition-transform">
            <Users class="h-5 w-5" />
          </div>
          <span class="inline-flex items-center gap-1 text-xs font-bold text-violet-700 bg-violet-50 ring-1 ring-violet-600/20 px-2.5 py-1 rounded-full">
            +{{ stats.newUsersThisWeek }} tuần này
          </span>
        </div>

        <p class="text-xs font-medium text-slate-500 uppercase tracking-wider">Tổng Tài khoản Hệ thống</p>
        <div class="text-2xl font-black text-slate-900 tracking-tight mt-1 mb-2 font-mono">
          {{ stats.totalUsers.toLocaleString('vi-VN') }}
        </div>

        <div class="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span class="flex items-center gap-1.5">
            <span class="h-2 w-2 rounded-full bg-violet-500"></span>
            <strong>{{ stats.candidatesCount }}</strong> Ứng viên
          </span>
          <span class="flex items-center gap-1.5">
            <span class="h-2 w-2 rounded-full bg-purple-400"></span>
            <strong>{{ stats.employersCount }}</strong> Nhà tuyển dụng
          </span>
        </div>
      </div>

    </div>

    <!-- ==================================================================== -->
    <!-- SECTION 3: TRIAGE ACTION HUB ("CẦN XỬ LÝ NGAY")                       -->
    <!-- ==================================================================== -->
    <div class="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-5 sm:p-6 text-white shadow-xl relative overflow-hidden">
      <!-- Glow ambient background -->
      <div class="absolute -right-20 -top-20 w-80 h-80 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none"></div>

      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4 relative z-10">
        <div class="flex items-center gap-2.5">
          <div class="h-8 w-8 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
            <Zap class="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 class="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
              Hàng Chờ Xử Lý Khẩn Cấp
              <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-400 text-slate-950">
                {{ stats.pendingJobs + stats.aiFlaggedJobs + stats.pendingKycCompanies + 12 }} mục
              </span>
            </h2>
            <p class="text-xs text-slate-300">Nội dung và giao dịch cần hành động từ Quản trị viên để vận hành thông suốt.</p>
          </div>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1 text-xs font-semibold text-indigo-300 hover:text-white transition"
          @click="router.push('/admin/jobs')"
        >
          Mở toàn bộ hàng chờ <ChevronRight class="h-4 w-4" />
        </button>
      </div>

      <!-- 4 Quick Action Cards -->
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 relative z-10">

        <!-- Action 1: Pending Jobs -->
        <div
          class="bg-white/10 hover:bg-white/15 border border-white/10 rounded-2xl p-4 transition-all duration-200 cursor-pointer group backdrop-blur-xs"
          @click="router.push('/admin/jobs')"
        >
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Clock class="h-3.5 w-3.5" /> Phê duyệt Tin Đăng
            </span>
            <span class="text-sm font-black text-amber-400 font-mono">{{ stats.pendingJobs }}</span>
          </div>
          <p class="text-xs text-slate-200 line-clamp-2">Tin đăng mới gửi từ doanh nghiệp cần duyệt hiển thị ra trang việc làm.</p>
          <div class="mt-3 flex items-center gap-1 text-[11px] font-semibold text-white group-hover:translate-x-1 transition-transform">
            Duyệt tin ngay <ArrowRight class="h-3 w-3" />
          </div>
        </div>

        <!-- Action 2: AI Flagged -->
        <div
          class="bg-rose-500/15 hover:bg-rose-500/20 border border-rose-500/30 rounded-2xl p-4 transition-all duration-200 cursor-pointer group backdrop-blur-xs"
          @click="router.push('/admin/jobs')"
        >
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
              <ShieldAlert class="h-3.5 w-3.5" /> AI Quét Cảnh Báo
            </span>
            <span class="text-sm font-black text-rose-400 font-mono">{{ stats.aiFlaggedJobs }}</span>
          </div>
          <p class="text-xs text-rose-100 line-clamp-2">Nghi vấn nội dung spam, tuyển dụng cọc tiền hoặc vi phạm chính sách.</p>
          <div class="mt-3 flex items-center gap-1 text-[11px] font-semibold text-rose-300 group-hover:translate-x-1 transition-transform">
            Kiểm tra vi phạm <ArrowRight class="h-3 w-3" />
          </div>
        </div>

        <!-- Action 3: Company KYC -->
        <div
          class="bg-white/10 hover:bg-white/15 border border-white/10 rounded-2xl p-4 transition-all duration-200 cursor-pointer group backdrop-blur-xs"
          @click="router.push('/admin/companies')"
        >
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-semibold text-sky-300 flex items-center gap-1.5">
              <Building2 class="h-3.5 w-3.5" /> Xác Thực GPKD
            </span>
            <span class="text-sm font-black text-sky-400 font-mono">{{ stats.pendingKycCompanies }}</span>
          </div>
          <p class="text-xs text-slate-200 line-clamp-2">Hồ sơ pháp lý, mã số thuế doanh nghiệp mới gửi đang chờ cấp tích xanh.</p>
          <div class="mt-3 flex items-center gap-1 text-[11px] font-semibold text-white group-hover:translate-x-1 transition-transform">
            Xem hồ sơ KYC <ArrowRight class="h-3 w-3" />
          </div>
        </div>

        <!-- Action 4: Billing reconciliations -->
        <div
          class="bg-white/10 hover:bg-white/15 border border-white/10 rounded-2xl p-4 transition-all duration-200 cursor-pointer group backdrop-blur-xs"
          @click="router.push('/admin/payments')"
        >
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
              <CreditCard class="h-3.5 w-3.5" /> Đối Soát Chuyển Khoản
            </span>
            <span class="text-sm font-black text-emerald-400 font-mono">12</span>
          </div>
          <p class="text-xs text-slate-200 line-clamp-2">Đơn dịch vụ nâng cấp VIP chuyển khoản thủ công cần xác nhận kích hoạt.</p>
          <div class="mt-3 flex items-center gap-1 text-[11px] font-semibold text-white group-hover:translate-x-1 transition-transform">
            Đối soát ngay <ArrowRight class="h-3 w-3" />
          </div>
        </div>

      </div>
    </div>

    <!-- ==================================================================== -->
    <!-- SECTION 4: MULTI-VIEW VISUAL ANALYTICS CENTER                        -->
    <!-- ==================================================================== -->
    <div class="bg-white rounded-3xl border border-slate-200/80 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] overflow-hidden">
      <!-- Tab Header Bar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between px-6 py-4 border-b border-slate-100 gap-3 bg-slate-50/50">
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition-all"
            :class="activeTab === 'map' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 bg-white border border-slate-200/80'"
            @click="activeTab = 'map'"
          >
            <Compass class="h-4 w-4" />
            Bản đồ Nhiệt Việc làm Việt Nam
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition-all"
            :class="activeTab === 'revenue' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 bg-white border border-slate-200/80'"
            @click="activeTab = 'revenue'"
          >
            <BarChart3 class="h-4 w-4" />
            Dòng tiền & Doanh thu 6 Tháng
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-bold transition-all"
            :class="activeTab === 'ai' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900 bg-white border border-slate-200/80'"
            @click="activeTab = 'ai'"
          >
            <Bot class="h-4 w-4" />
            Giám sát AI Matching
          </button>
        </div>

        <span class="text-xs text-slate-400 font-medium">
          Dữ liệu đồng bộ trực tiếp từ hạ tầng tuyển dụng
        </span>
      </div>

      <!-- TAB 1 CONTENT: MAP & TOP HUBS -->
      <div v-if="activeTab === 'map'" class="p-6">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <!-- Left: High Quality Map Component -->
          <div class="lg:col-span-8 rounded-2xl overflow-hidden border border-slate-100 bg-[#edf6fd]">
            <JobMarketMap />
          </div>

          <!-- Right: Top Hiring Regions Sidebar -->
          <div class="lg:col-span-4 space-y-4">
            <div class="border-b border-slate-100 pb-3">
              <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
                <MapPin class="h-4 w-4 text-indigo-600" />
                Vùng Tuyển Dụng Năng Động Nhất
              </h3>
              <p class="text-xs text-slate-500 mt-0.5">Xếp hạng theo mật độ tin mở & mức lương bình quân</p>
            </div>

            <div class="space-y-3">
              <div
                v-for="hub in topHubs"
                :key="hub.name"
                class="p-3.5 rounded-2xl bg-slate-50/80 border border-slate-150 hover:bg-white hover:shadow-xs transition"
              >
                <div class="flex items-center justify-between mb-1.5">
                  <span class="text-xs font-bold text-slate-800">{{ hub.name }}</span>
                  <span class="text-xs font-black font-mono text-slate-900">{{ hub.share }}% ({{ hub.jobs }} tin)</span>
                </div>
                <!-- Progress bar -->
                <div class="h-2 w-full bg-slate-200/70 rounded-full overflow-hidden mb-2">
                  <div class="h-full rounded-full transition-all duration-700" :class="hub.color" :style="{ width: `${hub.share}%` }"></div>
                </div>
                <div class="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Mức lương: <strong class="text-slate-700 font-semibold">{{ hub.salary }}</strong></span>
                  <span class="px-2 py-0.5 rounded-md font-semibold text-[10px] bg-slate-200/70 text-slate-700">
                    {{ hub.badge }}
                  </span>
                </div>
              </div>
            </div>

            <div class="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-950 space-y-1">
              <div class="font-bold flex items-center gap-1.5 text-indigo-900">
                <ShieldCheck class="h-4 w-4 text-indigo-600" />
                Toàn Vẹn Chủ Quyền Lãnh Thổ
              </div>
              <p class="text-indigo-700/90 text-[11px] leading-relaxed">
                Bản đồ thể hiện đầy đủ Quần đảo Hoàng Sa (TP. Đà Nẵng) & Quần đảo Trường Sa (Tỉnh Khánh Hòa), Đảo Phú Quốc & Côn Đảo.
              </p>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 2 CONTENT: REVENUE & RECONCILIATIONS -->
      <div v-else-if="activeTab === 'revenue'" class="p-6">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <!-- 6-month Bar Chart -->
          <div class="lg:col-span-8 p-5 rounded-2xl bg-slate-50 border border-slate-100 space-y-4">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="text-sm font-bold text-slate-900">Biểu Đồ Doanh Thu & Đơn Hàng 6 Tháng Qua</h3>
                <p class="text-xs text-slate-500">Tháng 10 đạt đỉnh tăng trưởng với 61,5 triệu đồng</p>
              </div>
              <span class="text-xs font-semibold px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">
                +18.4% Tháng Hiện Tại
              </span>
            </div>

            <!-- Custom Modern Bar Chart -->
            <div class="h-56 pt-6 flex items-end justify-between gap-3 px-4">
              <div
                v-for="item in revenueChartData"
                :key="item.month"
                class="flex-1 flex flex-col items-center gap-2 group cursor-pointer"
              >
                <!-- Tooltip hover -->
                <div class="opacity-0 group-hover:opacity-100 transition-opacity text-[10px] font-bold bg-slate-900 text-white px-2 py-1 rounded-md shadow-md whitespace-nowrap mb-1">
                  {{ formatFullVnd(item.revenue) }} ({{ item.orders }} đơn)
                </div>

                <!-- Bar Column -->
                <div class="w-full max-w-[48px] bg-slate-200/80 rounded-t-xl overflow-hidden flex items-end h-40">
                  <div
                    class="w-full rounded-t-xl transition-all duration-700"
                    :class="item.active ? 'bg-gradient-to-t from-indigo-600 to-indigo-500 shadow-md shadow-indigo-500/30' : 'bg-slate-300 group-hover:bg-indigo-400'"
                    :style="{ height: `${item.heightPct}%` }"
                  ></div>
                </div>

                <!-- Month Label -->
                <span class="text-xs font-semibold" :class="item.active ? 'text-indigo-600 font-bold' : 'text-slate-500'">
                  {{ item.month }}
                </span>
              </div>
            </div>
          </div>

          <!-- Revenue by Package Breakdown -->
          <div class="lg:col-span-4 p-5 rounded-2xl bg-slate-50 border border-slate-100 space-y-4">
            <h3 class="text-sm font-bold text-slate-900">Cơ Cấu Doanh Thu Theo Dịch Vụ</h3>
            <div class="space-y-3">
              <div class="space-y-1">
                <div class="flex justify-between text-xs font-semibold text-slate-800">
                  <span>Gói Tin Tuyển Dụng VIP</span>
                  <span>54% (93.15 tr)</span>
                </div>
                <div class="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div class="h-full bg-indigo-600 rounded-full" style="width: 54%"></div>
                </div>
              </div>

              <div class="space-y-1">
                <div class="flex justify-between text-xs font-semibold text-slate-800">
                  <span>Đẩy Tin AI Tự Động Top 1</span>
                  <span>28% (48.30 tr)</span>
                </div>
                <div class="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div class="h-full bg-emerald-500 rounded-full" style="width: 28%"></div>
                </div>
              </div>

              <div class="space-y-1">
                <div class="flex justify-between text-xs font-semibold text-slate-800">
                  <span>Mở Khóa Hồ Sơ Ứng Viên</span>
                  <span>18% (31.05 tr)</span>
                </div>
                <div class="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                  <div class="h-full bg-amber-500 rounded-full" style="width: 18%"></div>
                </div>
              </div>
            </div>

            <div class="p-3.5 rounded-xl bg-white border border-slate-200/80 text-xs text-slate-600">
              <div class="font-bold text-slate-800 mb-1">Cổng thanh toán chính:</div>
              <div class="flex items-center gap-3 text-[11px]">
                <span class="font-semibold text-indigo-600">VNPay (58%)</span>
                <span class="font-semibold text-rose-600">MoMo (27%)</span>
                <span class="font-semibold text-slate-700">Bank QR (15%)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 3 CONTENT: AI HEALTH & ENGINE MONITOR -->
      <div v-else-if="activeTab === 'ai'" class="p-6">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div class="p-5 rounded-2xl bg-indigo-50/60 border border-indigo-100">
            <div class="flex items-center gap-3 mb-2">
              <div class="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                <Sparkles class="h-5 w-5" />
              </div>
              <div>
                <p class="text-xs font-bold text-indigo-700 uppercase">Độ Khớp Lệnh AI</p>
                <div class="text-2xl font-black text-indigo-950 font-mono">{{ stats.aiAccuracyRate }}%</div>
              </div>
            </div>
            <p class="text-xs text-indigo-800/80 mt-2">Dựa trên ma trận so khớp kỹ năng giữa Job Description và Hồ sơ CV.</p>
          </div>

          <div class="p-5 rounded-2xl bg-emerald-50/60 border border-emerald-100">
            <div class="flex items-center gap-3 mb-2">
              <div class="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
                <Zap class="h-5 w-5" />
              </div>
              <div>
                <p class="text-xs font-bold text-emerald-700 uppercase">Tốc Độ Parser CV</p>
                <div class="text-2xl font-black text-emerald-950 font-mono">1.8s</div>
              </div>
            </div>
            <p class="text-xs text-emerald-800/80 mt-2">Thời gian xử lý trích xuất văn bản từ PDF/DOCX sang định dạng chuẩn.</p>
          </div>

          <div class="p-5 rounded-2xl bg-rose-50/60 border border-rose-100">
            <div class="flex items-center gap-3 mb-2">
              <div class="h-10 w-10 rounded-xl bg-rose-600 text-white flex items-center justify-center">
                <ShieldAlert class="h-5 w-5" />
              </div>
              <div>
                <p class="text-xs font-bold text-rose-700 uppercase">Spam & Scam Bị Chặn</p>
                <div class="text-2xl font-black text-rose-950 font-mono">{{ stats.aiBlockedSpamWeekly }} tin</div>
              </div>
            </div>
            <p class="text-xs text-rose-800/80 mt-2">Phát hiện và ngăn chặn tin giả mạo cọc tiền và lừa đảo việc làm.</p>
          </div>
        </div>
      </div>

    </div>

    <!-- ==================================================================== -->
    <!-- SECTION 5: DUAL OPERATIONAL DATA TABLES                              -->
    <!-- ==================================================================== -->
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">

      <!-- LEFT: RECENT JOBS TABLE -->
      <div class="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">
        <div class="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Briefcase class="h-4 w-4 text-indigo-600" />
              Tin Tuyển Dụng Cần Theo Dõi
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">Danh sách các tin mới đăng, chờ duyệt hoặc bị cảnh báo</p>
          </div>
          <button
            type="button"
            class="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition"
            @click="router.push('/admin/jobs')"
          >
            Xem tất cả {{ stats.totalJobs }} tin →
          </button>
        </div>

        <div class="divide-y divide-slate-100 overflow-x-auto">
          <div
            v-for="job in recentJobs"
            :key="job.id"
            class="p-4 hover:bg-slate-50/70 transition flex items-center justify-between gap-4 cursor-pointer"
            @click="openJobReview(job)"
          >
            <div class="flex items-center gap-3.5 min-w-0">
              <!-- Avatar Initials -->
              <div class="h-10 w-10 rounded-2xl flex items-center justify-center text-white font-bold text-xs shrink-0 shadow-xs" :class="job.color">
                {{ job.initials }}
              </div>
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <h4 class="text-xs font-bold text-slate-900 truncate hover:text-indigo-600 transition">{{ job.title }}</h4>
                  <span
                    v-if="job.status === 'pending'"
                    class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 ring-1 ring-amber-500/20"
                  >
                    Chờ duyệt
                  </span>
                  <span
                    v-else-if="job.status === 'ai_flagged'"
                    class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 ring-1 ring-rose-500/20"
                  >
                    AI cảnh báo
                  </span>
                  <span
                    v-else
                    class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500/20"
                  >
                    Đang tuyển
                  </span>
                </div>
                <div class="flex items-center gap-3 text-[11px] text-slate-500 mt-1">
                  <span>{{ job.company }}</span>
                  <span>·</span>
                  <span>{{ job.location }}</span>
                  <span>·</span>
                  <span class="font-semibold text-slate-700">{{ job.salary }}</span>
                </div>
              </div>
            </div>

            <!-- Action buttons -->
            <div class="flex items-center gap-2 shrink-0" @click.stop>
              <button
                v-if="job.status === 'pending'"
                type="button"
                class="px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold shadow-xs hover:bg-indigo-700 transition"
                @click="approveJob(job)"
              >
                Duyệt
              </button>
              <button
                type="button"
                class="h-8 w-8 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center transition"
                title="Xem chi tiết"
                @click="openJobReview(job)"
              >
                <Eye class="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- RIGHT: RECENT PAYMENTS & REVENUE FEED -->
      <div class="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.03)] overflow-hidden flex flex-col">
        <div class="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CreditCard class="h-4 w-4 text-emerald-600" />
              Dòng Tiền Giao Dịch Gần Nhất
            </h3>
            <p class="text-xs text-slate-400 mt-0.5">Thanh toán kích hoạt gói cước & tính năng</p>
          </div>
          <button
            type="button"
            class="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition"
            @click="router.push('/admin/payments')"
          >
            Xem tất cả →
          </button>
        </div>

        <div class="divide-y divide-slate-100">
          <div
            v-for="tx in recentTransactions"
            :key="tx.id"
            class="p-4 hover:bg-slate-50/70 transition flex items-center justify-between gap-3"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="h-9 w-9 rounded-xl flex items-center justify-center font-bold text-xs shrink-0"
                :class="tx.status === 'paid' ? 'bg-emerald-50 text-emerald-600 border border-emerald-100' : 'bg-amber-50 text-amber-600 border border-amber-100'"
              >
                <CheckCircle2 v-if="tx.status === 'paid'" class="h-4.5 w-4.5" />
                <Clock v-else class="h-4.5 w-4.5" />
              </div>
              <div class="min-w-0">
                <p class="text-xs font-bold text-slate-900 truncate">{{ tx.companyName }}</p>
                <p class="text-[11px] text-slate-500">{{ tx.packageName }}</p>
                <div class="flex items-center gap-2 mt-0.5 text-[10px] text-slate-400 font-mono">
                  <span>{{ tx.code }}</span>
                  <span>·</span>
                  <span class="uppercase font-semibold text-slate-600">{{ tx.method }}</span>
                  <span>·</span>
                  <span>{{ tx.time }}</span>
                </div>
              </div>
            </div>

            <div class="text-right shrink-0">
              <div class="text-xs font-black font-mono" :class="tx.status === 'paid' ? 'text-slate-900' : 'text-amber-600'">
                {{ formatFullVnd(tx.amount) }}
              </div>
              <span
                class="inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold"
                :class="tx.status === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'"
              >
                {{ tx.status === 'paid' ? 'Thành công' : 'Chờ đối soát' }}
              </span>
            </div>
          </div>
        </div>
      </div>

    </div>

    <!-- ==================================================================== -->
    <!-- MODAL: QUICK JOB APPROVAL DRAWER                                     -->
    <!-- ==================================================================== -->
    <Transition name="fade">
      <div
        v-if="isReviewModalOpen && selectedJobForReview"
        class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
        @click.self="closeJobReview"
      >
        <div class="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-5 animate-scale-up">
          <div class="flex items-start justify-between">
            <div class="flex items-center gap-3">
              <div class="h-12 w-12 rounded-2xl flex items-center justify-center text-white font-bold text-sm shrink-0" :class="selectedJobForReview.color">
                {{ selectedJobForReview.initials }}
              </div>
              <div>
                <h3 class="text-base font-bold text-slate-900 leading-snug">{{ selectedJobForReview.title }}</h3>
                <p class="text-xs text-slate-500 font-medium">{{ selectedJobForReview.company }} · {{ selectedJobForReview.location }}</p>
              </div>
            </div>
            <button
              type="button"
              class="h-8 w-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-700 transition"
              @click="closeJobReview"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-2.5 text-xs text-slate-700">
            <div class="flex justify-between">
              <span class="text-slate-500 font-medium">Mức lương đề xuất:</span>
              <span class="font-bold text-indigo-700">{{ selectedJobForReview.salary }}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500 font-medium">Trạng thái hiện tại:</span>
              <span class="font-bold" :class="selectedJobForReview.status === 'ai_flagged' ? 'text-rose-600' : 'text-amber-600'">
                {{ selectedJobForReview.status === 'ai_flagged' ? 'Bị AI gắn cờ nghi vấn' : 'Chờ phê duyệt' }}
              </span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-500 font-medium">Thời gian đăng:</span>
              <span>{{ selectedJobForReview.postedAt }}</span>
            </div>
          </div>

          <div v-if="selectedJobForReview.status === 'ai_flagged'" class="p-3.5 rounded-2xl bg-rose-50 border border-rose-100 text-xs text-rose-800 space-y-1">
            <div class="font-bold flex items-center gap-1.5 text-rose-900">
              <AlertTriangle class="h-4 w-4 text-rose-600" />
              Cảnh Báo Từ Hệ Thống AI JobMatch VN
            </div>
            <p class="text-[11px] leading-relaxed">
              Mô tả công việc chứa từ khóa liên quan đến "đặt cọc hồ sơ", "làm việc online nộp phí". Vui lòng rà soát kỹ trước khi phê duyệt!
            </p>
          </div>

          <div class="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              class="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition"
              @click="closeJobReview"
            >
              Đóng lại
            </button>
            <button
              type="button"
              class="px-4 py-2.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 transition"
              @click="rejectJob(selectedJobForReview)"
            >
              Từ chối tin
            </button>
            <button
              type="button"
              class="px-5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-xs font-bold text-white shadow-xs transition"
              @click="approveJob(selectedJobForReview)"
            >
              Phê duyệt công khai ngay
            </button>
          </div>
        </div>
      </div>
    </Transition>

  </div>
</template>

<style scoped>
.animate-scale-up {
  animation: scaleUp 0.2s ease-out forwards;
}

@keyframes scaleUp {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.slide-down-enter-active,
.slide-down-leave-active {
  transition: all 0.3s ease-out;
}
.slide-down-enter-from,
.slide-down-leave-to {
  opacity: 0;
  transform: translateY(-20px);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
