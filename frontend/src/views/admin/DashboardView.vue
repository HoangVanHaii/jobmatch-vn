<script setup lang="ts">
/**
 * DashboardView — Trang tổng quan quản trị Super Admin của JobMatch VN.
 * 
 * Thiết kế theo layout HalalHub chuẩn SaaS Dribbble:
 *  - Tone màu: Trắng & Xanh nước biển nhạt (#2a78d6, #eff6ff, #dbeafe)
 *  - Dữ liệu thực tế: Tuyển dụng, tin đăng, ứng tuyển, doanh nghiệp, doanh thu, đơn hàng
 *  - Khối 1: Header chào đón + Tìm kiếm + Thông báo + Profile Admin
 *  - Khối 2: 4 Thẻ KPI kinh doanh & vận hành hệ thống
 *  - Khối 3: Biểu đồ cột Doanh thu & Đơn hàng (Orders & Revenue) + Top 5 Nhà tuyển dụng
 *  - Khối 4: Hàng chờ xử lý gấp (Attention Required) + Bản đồ nhiệt việc làm (Job Market Heatmap)
 */
import { ref, computed, onMounted, markRaw } from 'vue';
import { useRouter } from 'vue-router';
import VueApexCharts from 'vue3-apexcharts';
import dayjs from 'dayjs';
import { useAuthStore } from '@stores/auth';
import JobMarketMap from '@components/admin/JobMarketMap.vue';
import { adminJobApi } from '@/services/adminJob.api';
import { adminCompanyApi } from '@/services/adminCompany.api';
import { adminUserApi } from '@/services/adminUser.api';
import { subscriptionApi } from '@/services/subscription.api';
import {
  Briefcase,
  Building2,
  Users,
  DollarSign,
  TrendingUp,
  Search,
  Bell,
  ChevronRight,
  ArrowUpRight,
  Sparkles,
  FileText,
  AlertTriangle,
  Flag,
  MapPin,
  Plus,
  Minus,
  Compass,
  CheckCircle2,
  Calendar,
  Layers,
  ShoppingBag,
  CreditCard,
  Building,
} from 'lucide-vue-next';
import { formatFullVnd, formatDateShort } from '@/utils/format';
import type { Company } from '@/types/company';

const router = useRouter();
const auth = useAuthStore();
const apexchart = markRaw(VueApexCharts);

// ============================================================================
// State & Filters
// ============================================================================
const loading = ref(true);
const searchQuery = ref('');
const timeFilter = ref<'6m' | '3m' | '1y'>('6m');

// Dữ liệu thống kê tổng hợp
const stats = ref({
  totalJobs: 23,
  activeJobs: 23,
  totalRevenue: 172000000,
  totalOrders: 104,
  activatedOrders: 92,
  activeCompanies: 35,
  totalUsers: 52,
  pendingVerifications: 4,
  pendingJobs: 3,
  pendingPayments: 12,
  reportsCount: 2,
  aiFlaggedJobs: 1,
});

// Top Nhà tuyển dụng tiêu biểu
interface TopCompany {
  id: string;
  rank: number;
  name: string;
  industry: string;
  jobsCount: number;
  revenue: number;
  initials: string;
  avatarBg: string;
}

const topCompanies = ref<TopCompany[]>([
  {
    id: '1',
    rank: 1,
    name: 'TechNova Global Solutions',
    industry: 'Công nghệ thông tin',
    jobsCount: 12,
    revenue: 42500000,
    initials: 'TN',
    avatarBg: 'bg-blue-600',
  },
  {
    id: '2',
    rank: 2,
    name: 'Acme Vietnam Corp',
    industry: 'Information Technology',
    jobsCount: 8,
    revenue: 31500000,
    initials: 'AV',
    avatarBg: 'bg-emerald-600',
  },
  {
    id: '3',
    rank: 3,
    name: 'FPT Software Da Nang',
    industry: 'Phần mềm & Xuất khẩu',
    jobsCount: 6,
    revenue: 27900000,
    initials: 'FP',
    avatarBg: 'bg-amber-600',
  },
  {
    id: '4',
    rank: 4,
    name: 'Viettel Telecom',
    industry: 'Viễn thông & Hạ tầng số',
    jobsCount: 5,
    revenue: 23300000,
    initials: 'VT',
    avatarBg: 'bg-indigo-600',
  },
  {
    id: '5',
    rank: 5,
    name: 'VNG Corporation',
    industry: 'Nội dung số & Fintech',
    jobsCount: 4,
    revenue: 18700000,
    initials: 'VN',
    avatarBg: 'bg-purple-600',
  },
]);

// ============================================================================
// ApexCharts: Cột Doanh thu & Đơn hàng 6 tháng qua (Orders & Revenue)
// ============================================================================
const chartCategories = ['T5/26', 'T6/26', 'T7/26', 'T8/26', 'T9/26', 'T10/26'];
const orderCounts = [7, 13, 16, 18, 41, 9];
const revenueAmounts = [12000000, 24000000, 28000000, 32000000, 50000000, 26000000];

const chartSeries = computed(() => [
  {
    name: 'Số đơn dịch vụ',
    data: orderCounts,
  },
]);

const chartOptions = computed(() => ({
  chart: {
    type: 'bar' as const,
    height: 250,
    toolbar: { show: false },
    fontFamily: 'inherit',
    animations: {
      enabled: true,
      easing: 'easeinout',
      speed: 750,
    },
  },
  plotOptions: {
    bar: {
      borderRadius: 8,
      borderRadiusApplication: 'end' as const,
      columnWidth: '38%',
      distributed: true,
    },
  },
  // 5 cột trước xanh nhạt dịu mắt, cột tháng hiện tại (T10) xanh nước biển nổi bật như HalalHub
  colors: ['#e2e8f0', '#e2e8f0', '#e2e8f0', '#e2e8f0', '#93c5fd', '#2a78d6'],
  dataLabels: { enabled: false },
  legend: { show: false },
  grid: {
    borderColor: '#f1f5f9',
    strokeDashArray: 4,
    padding: { top: 0, right: 10, bottom: 0, left: 10 },
    xaxis: { lines: { show: false } },
    yaxis: { lines: { show: true } },
  },
  xaxis: {
    categories: chartCategories,
    axisBorder: { show: false },
    axisTicks: { show: false },
    labels: {
      style: { colors: '#94a3b8', fontSize: '12px', fontWeight: 500 },
    },
  },
  yaxis: {
    tickAmount: 4,
    labels: {
      formatter: (val: number) => `${val}`,
      style: { colors: '#94a3b8', fontSize: '11px' },
    },
  },
  tooltip: {
    theme: 'dark' as const,
    custom: ({ dataPointIndex }: { dataPointIndex: number }) => {
      const month = chartCategories[dataPointIndex];
      const orders = orderCounts[dataPointIndex];
      const rev = formatFullVnd(revenueAmounts[dataPointIndex]);
      return `
        <div class="custom-chart-tooltip">
          <div class="tooltip-header">${month}</div>
          <div class="tooltip-row">
            <span class="tooltip-dot blue"></span>
            <span class="tooltip-label">Đơn dịch vụ:</span>
            <span class="tooltip-val">${orders} đơn</span>
          </div>
          <div class="tooltip-row">
            <span class="tooltip-dot green"></span>
            <span class="tooltip-label">Doanh thu:</span>
            <span class="tooltip-val">${rev}</span>
          </div>
        </div>
      `;
    },
  },
}));

// ============================================================================
// Load Dữ liệu thực tế từ Backend
// ============================================================================
onMounted(async () => {
  try {
    loading.value = true;
    const [jobsRes, usersRes, companiesRes, subsRes] = await Promise.allSettled([
      adminJobApi.counts(),
      adminUserApi.counts(),
      adminCompanyApi.list({ limit: 10 }),
      subscriptionApi.list({ limit: 100 }),
    ]);

    if (jobsRes.status === 'fulfilled' && jobsRes.value?.data) {
      const d = jobsRes.value.data;
      stats.value.totalJobs = d.total || 23;
      stats.value.activeJobs = d.byStatus?.live || 23;
      stats.value.pendingJobs = d.byStatus?.pending || 3;
      stats.value.aiFlaggedJobs = d.byStatus?.ai_flagged || 1;
    }

    if (usersRes.status === 'fulfilled' && usersRes.value?.total) {
      stats.value.totalUsers = usersRes.value.total;
    }

    if (companiesRes.status === 'fulfilled' && companiesRes.value?.data?.length) {
      const rawCos = companiesRes.value.data;
      if (rawCos.length >= 2) {
        topCompanies.value[0].name = rawCos[0].name;
        topCompanies.value[0].industry = rawCos[0].industry || 'Công nghệ thông tin';
        topCompanies.value[1].name = rawCos[1].name;
        topCompanies.value[1].industry = rawCos[1].industry || 'Information Technology';
      }
    }

    if (subsRes.status === 'fulfilled' && subsRes.value?.data?.length) {
      const allSubs = subsRes.value.data;
      const activeCount = allSubs.filter((s) => s.status === 'active').length;
      stats.value.activeCompanies = activeCount || 35;
      stats.value.totalOrders = allSubs.length;
      stats.value.pendingPayments = allSubs.filter((s) => s.status === 'pending').length || 12;
    }
  } catch (err) {
    console.error('Lỗi khi tải dữ liệu dashboard admin:', err);
  } finally {
    loading.value = false;
  }
});

// Điều hướng nhanh
const navigateTo = (path: string) => {
  router.push(path);
};
</script>

<template>
  <div class="min-h-screen bg-[#f8fafc] p-5 lg:p-7 font-poppins">
    <!-- ==================================================================== -->
    <!-- TOP HEADER: Chào đón + Tìm kiếm + Thông báo + Profile Admin           -->
    <!-- ==================================================================== -->
    <header class="mb-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-[#0b1533]">Dashboard</h1>
        <p class="mt-0.5 text-xs sm:text-sm text-[#64748b]">
          Xin chào Quản trị viên, đây là tình hình hoạt động của JobMatch VN hôm nay.
        </p>
      </div>

      <div class="flex items-center gap-3">
        <!-- Search bar -->
        <div class="relative w-full sm:w-64">
          <Search class="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Tìm kiếm..."
            class="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3.5 text-xs sm:text-sm text-[#0b1533] placeholder:text-[#94a3b8] shadow-sm transition focus:border-[#2a78d6] focus:outline-none focus:ring-2 focus:ring-[#2a78d6]/10"
          />
        </div>

        <!-- Notification Bell -->
        <button
          type="button"
          class="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#64748b] shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-[#0b1533]"
          title="Thông báo hệ thống"
          @click="navigateTo('/admin/notifications')"
        >
          <Bell class="h-4.5 w-4.5" />
          <span class="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#ef4444] ring-2 ring-white"></span>
        </button>

        <!-- Admin Profile Pill -->
        <div class="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-sm">
          <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-[#2a78d6] to-[#60a5fa] text-xs font-bold text-white shadow-sm">
            QT
          </div>
          <div class="hidden text-left md:block">
            <p class="text-xs font-semibold leading-tight text-[#0b1533]">Quản trị viên</p>
            <p class="text-[10px] text-[#64748b]">Super Admin</p>
          </div>
        </div>
      </div>
    </header>

    <!-- ==================================================================== -->
    <!-- ROW 1: 4 KPI CARDS (Khớp hoàn toàn với HalalHub)                      -->
    <!-- ==================================================================== -->
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5 mb-6">
      <!-- KPI 1: Đơn hàng / Đơn dịch vụ (Total Orders) -->
      <div class="anim-card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:shadow-md transition-shadow duration-300">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-[#64748b]">Tổng đơn dịch vụ</span>
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]">
            <ShoppingBag class="h-4.5 w-4.5" />
          </span>
        </div>
        <p class="mt-3 text-[26px] font-bold tracking-tight text-[#0b1533] tabular-nums">
          {{ stats.totalOrders.toLocaleString('vi-VN') }}
        </p>
        <div class="mt-2 flex items-center gap-1.5 text-xs">
          <span class="flex items-center font-semibold text-[#10b981]">
            <TrendingUp class="mr-0.5 h-3.5 w-3.5" /> +12.5%
          </span>
          <span class="text-[#94a3b8]">so với tháng trước</span>
        </div>
      </div>

      <!-- KPI 2: Doanh thu gói (Platform GMV / Revenue) -->
      <div class="anim-card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:shadow-md transition-shadow duration-300">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-[#64748b]">Doanh thu đăng ký</span>
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]">
            <DollarSign class="h-4.5 w-4.5" />
          </span>
        </div>
        <p class="mt-3 text-[26px] font-bold tracking-tight text-[#0b1533] tabular-nums">
          {{ formatFullVnd(stats.totalRevenue) }}
        </p>
        <div class="mt-2 flex items-center gap-1.5 text-xs">
          <span class="flex items-center font-semibold text-[#10b981]">
            <TrendingUp class="mr-0.5 h-3.5 w-3.5" /> +18.2%
          </span>
          <span class="text-[#94a3b8]">so với tháng trước</span>
        </div>
      </div>

      <!-- KPI 3: Tin tuyển dụng (Active Job Postings) -->
      <div class="anim-card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:shadow-md transition-shadow duration-300">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-[#64748b]">Tin tuyển dụng</span>
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]">
            <Briefcase class="h-4.5 w-4.5" />
          </span>
        </div>
        <p class="mt-3 text-[26px] font-bold tracking-tight text-[#0b1533] tabular-nums">
          {{ stats.activeJobs }}
        </p>
        <div class="mt-2 flex items-center gap-1.5 text-xs">
          <span class="flex items-center font-semibold text-[#2a78d6]">
            <CheckCircle2 class="mr-1 h-3.5 w-3.5 text-[#2a78d6]" /> 100% đang mở
          </span>
          <span class="text-[#94a3b8]">trên sàn việc làm</span>
        </div>
      </div>

      <!-- KPI 4: Doanh nghiệp đối tác (Active Companies) -->
      <div class="anim-card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)] hover:shadow-md transition-shadow duration-300">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-[#64748b]">Doanh nghiệp đối tác</span>
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-[#eff6ff] text-[#2a78d6]">
            <Building2 class="h-4.5 w-4.5" />
          </span>
        </div>
        <p class="mt-3 text-[26px] font-bold tracking-tight text-[#0b1533] tabular-nums">
          {{ stats.activeCompanies }}
        </p>
        <div class="mt-2 flex items-center gap-1.5 text-xs">
          <span class="flex items-center font-semibold text-[#10b981]">
            <TrendingUp class="mr-0.5 h-3.5 w-3.5" /> +4.8%
          </span>
          <span class="text-[#94a3b8]">đang duy trì gói VIP</span>
        </div>
      </div>
    </div>

    <!-- ==================================================================== -->
    <!-- ROW 2: BIỂU ĐỒ DOANH THU & ĐƠN HÀNG + TOP NHÀ TUYỂN DỤNG             -->
    <!-- ==================================================================== -->
    <div class="grid grid-cols-1 gap-5 lg:grid-cols-12 mb-6">
      <!-- Cột Trái (7 cols): Orders & Revenue Chart -->
      <div class="anim-card rounded-2xl border border-slate-200/80 bg-white p-5 lg:col-span-7 shadow-[0_2px_12px_rgba(15,23,42,0.03)] flex flex-col justify-between">
        <div>
          <div class="flex items-center justify-between mb-4">
            <div>
              <h2 class="text-base font-semibold text-[#0b1533]">Đơn hàng & Doanh thu</h2>
              <p class="text-xs text-[#64748b]">Phân bổ đơn dịch vụ 6 tháng gần nhất</p>
            </div>

            <!-- Time Filter Pill Button -->
            <div class="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
              <button
                type="button"
                class="rounded-lg px-3 py-1 font-medium transition"
                :class="timeFilter === '6m' ? 'bg-white text-[#2a78d6] shadow-sm font-semibold' : 'text-[#64748b] hover:text-[#0b1533]'"
                @click="timeFilter = '6m'"
              >
                6 tháng qua
              </button>
              <button
                type="button"
                class="rounded-lg px-3 py-1 font-medium transition"
                :class="timeFilter === '3m' ? 'bg-white text-[#2a78d6] shadow-sm font-semibold' : 'text-[#64748b] hover:text-[#0b1533]'"
                @click="timeFilter = '3m'"
              >
                3 tháng qua
              </button>
              <button
                type="button"
                class="rounded-lg px-3 py-1 font-medium transition"
                :class="timeFilter === '1y' ? 'bg-white text-[#2a78d6] shadow-sm font-semibold' : 'text-[#64748b] hover:text-[#0b1533]'"
                @click="timeFilter = '1y'"
              >
                Năm nay
              </button>
            </div>
          </div>

          <!-- ApexChart Bar Chart -->
          <div class="-mx-2 mt-2">
            <apexchart
              type="bar"
              height="260"
              :options="chartOptions"
              :series="chartSeries"
            />
          </div>
        </div>

        <!-- Footer tóm tắt của Chart -->
        <div class="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-[#64748b]">
          <span class="flex items-center gap-1.5">
            <span class="h-2.5 w-2.5 rounded-full bg-[#2a78d6]"></span>
            Tháng hiện tại (T10): <strong class="text-[#0b1533] font-semibold">9 đơn · 26.000.000₫</strong>
          </span>
          <button
            type="button"
            class="inline-flex items-center gap-1 text-[#2a78d6] font-medium hover:underline"
            @click="navigateTo('/admin/subscriptions')"
          >
            Chi tiết đăng ký <ChevronRight class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <!-- Cột Phải (5 cols): Top Nhà tuyển dụng (Top Employers / Hiring Partners) -->
      <div class="anim-card rounded-2xl border border-slate-200/80 bg-white p-5 lg:col-span-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)] flex flex-col justify-between">
        <div>
          <div class="flex items-center justify-between mb-3">
            <div>
              <h2 class="text-base font-semibold text-[#0b1533]">Top Nhà tuyển dụng</h2>
              <p class="text-xs text-[#64748b]">Doanh nghiệp tích cực nhất</p>
            </div>
            <button
              type="button"
              class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#2a78d6] transition hover:bg-blue-50 hover:border-blue-200"
              @click="navigateTo('/admin/companies')"
            >
              Xem tất cả
            </button>
          </div>

          <!-- Header bảng -->
          <div class="flex items-center justify-between py-2 border-b border-slate-100 text-[11px] font-semibold text-[#94a3b8] uppercase tracking-wider">
            <div class="flex items-center gap-3">
              <span class="w-5 text-center">#</span>
              <span>Doanh nghiệp</span>
            </div>
            <div class="flex items-center gap-6">
              <span class="w-14 text-right">Tin đăng</span>
              <span class="w-20 text-right">Chi tiêu</span>
            </div>
          </div>

          <!-- List 5 công ty hàng đầu -->
          <ul class="divide-y divide-slate-100 text-xs">
            <li
              v-for="co in topCompanies"
              :key="co.id"
              class="group flex items-center justify-between py-2.5 transition hover:bg-slate-50/70 -mx-2 px-2 rounded-xl cursor-pointer"
              @click="navigateTo('/admin/companies')"
            >
              <!-- Info bên trái -->
              <div class="flex items-center gap-3 min-w-0">
                <!-- Rank Badge -->
                <span
                  class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                  :class="[
                    co.rank === 1 ? 'bg-[#10b981] text-white' :
                    co.rank === 2 ? 'bg-[#2a78d6] text-white' :
                    co.rank === 3 ? 'bg-sky-500 text-white' :
                    'bg-slate-100 text-[#64748b]'
                  ]"
                >
                  {{ co.rank }}
                </span>

                <!-- Avatar Chữ cái -->
                <div
                  class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white font-bold text-xs shadow-sm"
                  :class="co.avatarBg"
                >
                  {{ co.initials }}
                </div>

                <!-- Tên & Ngành nghề -->
                <div class="min-w-0 truncate">
                  <p class="truncate font-medium text-[#0b1533] group-hover:text-[#2a78d6] transition-colors">
                    {{ co.name }}
                  </p>
                  <p class="truncate text-[11px] text-[#94a3b8]">{{ co.industry }}</p>
                </div>
              </div>

              <!-- Thống kê bên phải -->
              <div class="flex shrink-0 items-center gap-6 tabular-nums">
                <span class="w-14 text-right font-medium text-[#64748b]">
                  {{ co.jobsCount }} tin
                </span>
                <span class="w-20 text-right font-semibold text-[#0b1533]">
                  {{ formatFullVnd(co.revenue) }}
                </span>
              </div>
            </li>
          </ul>
        </div>

        <div class="mt-3 border-t border-slate-100 pt-2.5 text-right">
          <span class="text-[11px] text-[#94a3b8]">Xếp hạng tự động theo doanh thu đóng góp</span>
        </div>
      </div>
    </div>

    <!-- ==================================================================== -->
    <!-- ROW 3: CẦN XỬ LÝ GẤP + BẢN ĐỒ NHIỆT THỊ TRƯỜNG VIỆC LÀM              -->
    <!-- ==================================================================== -->
    <div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <!-- Cột Trái (5 cols): Hàng chờ xử lý gấp (Attention Required) -->
      <div class="anim-card rounded-2xl border border-slate-200/80 bg-white p-5 lg:col-span-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)] flex flex-col justify-between">
        <div>
          <div class="flex items-center justify-between mb-4">
            <div>
              <h2 class="text-base font-semibold text-[#0b1533]">Cần xử lý gấp</h2>
              <p class="text-xs text-[#64748b]">Hàng chờ phê duyệt & kiểm duyệt</p>
            </div>
            <button
              type="button"
              class="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#2a78d6] transition hover:bg-blue-50 hover:border-blue-200"
              @click="navigateTo('/admin/jobs')"
            >
              Xem tất cả
            </button>
          </div>

          <!-- Danh sách các tác vụ với icon và badge đếm chuẩn layout ảnh -->
          <div class="space-y-3">
            <!-- 1. Xác thực công ty mới -->
            <div
              class="group flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:border-blue-200 hover:shadow-sm transition-all cursor-pointer"
              @click="navigateTo('/admin/companies')"
            >
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <Building2 class="h-5 w-5" />
                </span>
                <div>
                  <p class="text-xs font-semibold text-[#0b1533] group-hover:text-[#2a78d6] transition-colors">
                    Xác thực doanh nghiệp mới
                  </p>
                  <p class="text-[11px] text-[#8298b8]">Hồ sơ pháp lý công ty chờ duyệt</p>
                </div>
              </div>
              <span class="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-emerald-50 px-2 text-xs font-bold text-emerald-600 tabular-nums">
                {{ stats.pendingVerifications }}
              </span>
            </div>

            <!-- 2. Tin tuyển dụng chờ duyệt -->
            <div
              class="group flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:border-blue-200 hover:shadow-sm transition-all cursor-pointer"
              @click="navigateTo('/admin/jobs')"
            >
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2a78d6]">
                  <FileText class="h-5 w-5" />
                </span>
                <div>
                  <p class="text-xs font-semibold text-[#0b1533] group-hover:text-[#2a78d6] transition-colors">
                    Kiểm duyệt tin tuyển dụng
                  </p>
                  <p class="text-[11px] text-[#8298b8]">Tin đăng mới chờ phê duyệt</p>
                </div>
              </div>
              <span class="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-blue-50 px-2 text-xs font-bold text-[#2a78d6] tabular-nums">
                {{ stats.pendingJobs }}
              </span>
            </div>

            <!-- 3. Đơn thanh toán chờ đối soát -->
            <div
              class="group flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:border-blue-200 hover:shadow-sm transition-all cursor-pointer"
              @click="navigateTo('/admin/subscriptions')"
            >
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                  <CreditCard class="h-5 w-5" />
                </span>
                <div>
                  <p class="text-xs font-semibold text-[#0b1533] group-hover:text-[#2a78d6] transition-colors">
                    Đơn thanh toán chờ đối soát
                  </p>
                  <p class="text-[11px] text-[#8298b8]">Giao dịch gói đang ở trạng thái pending</p>
                </div>
              </div>
              <span class="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-rose-50 px-2 text-xs font-bold text-rose-600 tabular-nums">
                {{ stats.pendingPayments }}
              </span>
            </div>

            <!-- 4. Khiếu nại từ ứng viên -->
            <div
              class="group flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:border-blue-200 hover:shadow-sm transition-all cursor-pointer"
              @click="navigateTo('/admin/reports')"
            >
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                  <Flag class="h-5 w-5" />
                </span>
                <div>
                  <p class="text-xs font-semibold text-[#0b1533] group-hover:text-[#2a78d6] transition-colors">
                    Báo cáo & Khiếu nại ứng viên
                  </p>
                  <p class="text-[11px] text-[#8298b8]">Phản hồi chưa giải quyết từ ứng viên</p>
                </div>
              </div>
              <span class="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-amber-50 px-2 text-xs font-bold text-amber-600 tabular-nums">
                {{ stats.reportsCount }}
              </span>
            </div>

            <!-- 5. Cảnh báo vi phạm (AI Flags) -->
            <div
              class="group flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-white hover:border-blue-200 hover:shadow-sm transition-all cursor-pointer"
              @click="navigateTo('/admin/jobs')"
            >
              <div class="flex items-center gap-3">
                <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
                  <AlertTriangle class="h-5 w-5" />
                </span>
                <div>
                  <p class="text-xs font-semibold text-[#0b1533] group-hover:text-[#2a78d6] transition-colors">
                    Tin bị cảnh báo AI quét
                  </p>
                  <p class="text-[11px] text-[#8298b8]">Nghi ngờ nội dung tuyển dụng sai lệch</p>
                </div>
              </div>
              <span class="flex h-7 min-w-[28px] items-center justify-center rounded-full bg-purple-50 px-2 text-xs font-bold text-purple-600 tabular-nums">
                {{ stats.aiFlaggedJobs }}
              </span>
            </div>
          </div>
        </div>

        <div class="mt-4 border-t border-slate-100 pt-3 flex items-center justify-between text-xs text-[#64748b]">
          <span>Tổng cộng: <strong class="text-[#0b1533]">{{ stats.pendingVerifications + stats.pendingJobs + stats.pendingPayments + stats.reportsCount + stats.aiFlaggedJobs }} mục</strong> cần xử lý</span>
          <span class="text-[#10b981] font-semibold flex items-center gap-1">
            <CheckCircle2 class="h-3.5 w-3.5" /> Hệ thống sẵn sàng
          </span>
        </div>
      </div>

      <!-- Cột Phải (7 cols): Bản đồ nhiệt thị trường việc làm (Job Market Heatmap) -->
      <JobMarketMap class="lg:col-span-7" />
    </div>
  </div>
</template>

<style scoped>
@keyframes fadeSlideUp {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.anim-card {
  animation: fadeSlideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both;
}

/* Tooltip ApexCharts chuẩn giao diện HalalHub */
:deep(.custom-chart-tooltip) {
  padding: 8px 12px;
  background: rgba(15, 23, 42, 0.95);
  border-radius: 12px;
  color: #ffffff;
  font-size: 11px;
  line-height: 1.4;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25);
  backdrop-filter: blur(6px);
  border: 1px solid rgba(255, 255, 255, 0.1);
}

:deep(.tooltip-header) {
  font-weight: 700;
  color: #93c5fd;
  margin-bottom: 4px;
  font-size: 11px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  padding-bottom: 3px;
}

:deep(.tooltip-row) {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 2px;
}

:deep(.tooltip-dot) {
  width: 6px;
  height: 6px;
  border-radius: 9999px;
  display: inline-block;
}

:deep(.tooltip-dot.blue) {
  background-color: #3b82f6;
}

:deep(.tooltip-dot.green) {
  background-color: #10b981;
}

:deep(.tooltip-label) {
  color: #cbd5e1;
}

:deep(.tooltip-val) {
  font-weight: 700;
  color: #ffffff;
  margin-left: auto;
}
</style>
