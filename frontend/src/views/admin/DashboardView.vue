<script setup lang="ts">
/**
 * DashboardV2View — JobMatch VN Admin Dashboard (Redesign v3)
 *
 * Bám sát 100% thiết kế mẫu (HI, ADMIN layout) nhưng thích ứng với hệ thống JobMatch VN.
 * Layout:
 *  - Left sidebar: navigation icons (navy #192a56)
 *  - Main area: Header greeting, 4 KPI cards, Candidate Flow + Bar chart, 2 tables
 *  - Right sidebar: Date + Week strip + Interview timeline
 *
 * Dữ liệu dashboard lấy từ các bảng/API tương ứng:
 *  - Card 1 (Tổng Users):         GET /admin/users/counts        → Table: users
 *  - Card 2 (Doanh nghiệp mới):   GET /companies                 → Table: companies
 *  - Card 3 (Tin tuyển đang live): GET /admin/jobs/counts        → Table: jobs (status=live)
 *  - Card 4 (Cần xử lý):          GET /admin/jobs/counts        → Table: jobs (pending+ai_flagged)
 *  - Candidate Flow:               Table: applications (applicationStatusEnum)
 *  - Monthly bar chart:            GET /admin/dashboard/monthly-hiring
 *  - Candidate list:               Table: applications + users
 *  - Company Details:              GET /companies (adminCompanyApi.list)
 *  - Interview timeline:           Table: interviews (scheduledAt, interviewType)
 */

import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { storeToRefs } from 'pinia';
import { useAuthStore } from '@stores/auth';
import { useAdminDashboardStore } from '@stores/adminDashboard';
import { adminCompanyApi } from '@/services/adminCompany.api';
import { interviewApi, type InterviewListItem } from '@/services/interview.api';
import { useToastStore } from '@stores/toast';
import {
  Search,
  ChevronDown,
  XCircle,
  ArrowUpRight,
  ArrowDownRight,
  ArrowRight,
  RefreshCw,
  LayoutDashboard,
  Users,
  Briefcase,
  Building2,
  AlertTriangle,
  Bell,
  Download,
  Check,
  Calendar,
  Clock,
  Mail,
  MapPin,
} from 'lucide-vue-next';

const router = useRouter();
const authStore = useAuthStore();
const toast = useToastStore();
const dashboardStore = useAdminDashboardStore();
const {
  headerStats,
  headerStatsLoaded,
  candidateFlow: rawCandidateFlow,
  monthlyHiring: rawMonthlyHiring,
  candidateList,
  candidatesLoading,
  loading: storeLoading,
  flowLoading,
  monthlyLoading,
} = storeToRefs(dashboardStore);

// ─────────────────────────────────────────────────────────────────────────────
// State
// ─────────────────────────────────────────────────────────────────────────────
const loading = ref(false);
const searchQuery = ref('');
const activeCandidatePeriod = ref('Mới nhất');
const availableCandidatePeriods = [
  'Mới nhất',
  '7 ngày qua',
  '30 ngày qua',
  'Tháng này',
  'Tháng trước',
];
const currentYear = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1;
const activeYear = ref(String(currentYear));
const availableYears = computed(() =>
  Array.from({ length: 5 }, (_, index) => String(currentYear - 4 + index)),
);
const availableMonths = computed(() =>
  Array.from({ length: 60 }, (_, index) => {
    const date = new Date(currentYear, currentMonth - 1 - index, 1);
    return `T${date.getMonth() + 1}-${date.getFullYear()}`;
  }),
);
const currentMonthKey = `T${currentMonth}-${currentYear}`;
const flowMonthFrom = ref(currentMonthKey);
const flowMonthTo = ref(currentMonthKey);
const hoveredBar = ref<string | null>(null);

const onYearChange = async () => {
  await dashboardStore.fetchMonthlyHiring(parseInt(activeYear.value, 10));
};

const onCandidatePeriodChange = async () => {
  await dashboardStore.fetchCandidateList(activeCandidatePeriod.value, 10);
};

function getAvatarColor(str: string): string {
  const colors = ['#192a56', '#7c3aed', '#059669', '#d97706', '#dc2626', '#2563eb', '#0891b2', '#7c2d12'];
  if (!str) return colors[0];
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
  }
  return colors[Math.abs(hash) % colors.length];
}

// Animation loading state cho biểu đồ tròn Donut
const isDonutLoading = ref(true);
let donutTimer: any = null;
let shuffleTimer: any = null;

// Hiệu ứng nhảy số % (Count-up animation) đồng bộ cùng biểu đồ tròn
const displayedHiredPct = ref(0);
const displayedOnHoldPct = ref(0);
const displayedDeclinedPct = ref(0);
const displayedWithdrewPct = ref(0);
let countUpAnimFrame: number | null = null;

function startShufflingPercentages() {
  if (countUpAnimFrame) {
    cancelAnimationFrame(countUpAnimFrame);
    countUpAnimFrame = null;
  }
  if (shuffleTimer) clearInterval(shuffleTimer);

  // Nhảy số ngẫu nhiên liên tục mỗi 45ms tạo hiệu ứng số nhảy loạn lúc đang tải
  shuffleTimer = setInterval(() => {
    displayedHiredPct.value = Math.floor(Math.random() * 65) + 10;
    displayedOnHoldPct.value = Math.floor(Math.random() * 65) + 10;
    displayedDeclinedPct.value = Math.floor(Math.random() * 45) + 5;
    displayedWithdrewPct.value = Math.floor(Math.random() * 35) + 5;
  }, 45);
}

function stopShufflingPercentages() {
  if (shuffleTimer) {
    clearInterval(shuffleTimer);
    shuffleTimer = null;
  }
}

function animateDonutPercentages(targetHired: number, targetOnHold: number, targetDeclined: number, targetWithdrew: number, duration = 650) {
  if (countUpAnimFrame) cancelAnimationFrame(countUpAnimFrame);
  const startHired = displayedHiredPct.value;
  const startOnHold = displayedOnHoldPct.value;
  const startDeclined = displayedDeclinedPct.value;
  const startWithdrew = displayedWithdrewPct.value;
  const startTime = performance.now();

  function update(currentTime: number) {
    const elapsed = currentTime - startTime;
    const progress = Math.min(elapsed / duration, 1);
    // Cubic ease-out đồng bộ với CSS cubic-bezier(0.16, 1, 0.3, 1) của donut
    const ease = 1 - Math.pow(1 - progress, 3);

    displayedHiredPct.value = Math.round(startHired + (targetHired - startHired) * ease);
    displayedOnHoldPct.value = Math.round(startOnHold + (targetOnHold - startOnHold) * ease);
    displayedDeclinedPct.value = Math.round(startDeclined + (targetDeclined - startDeclined) * ease);
    displayedWithdrewPct.value = Math.round(startWithdrew + (targetWithdrew - startWithdrew) * ease);

    if (progress < 1) {
      countUpAnimFrame = requestAnimationFrame(update);
    } else {
      displayedHiredPct.value = targetHired;
      displayedOnHoldPct.value = targetOnHold;
      displayedDeclinedPct.value = targetDeclined;
      displayedWithdrewPct.value = targetWithdrew;
      countUpAnimFrame = null;
    }
  }

  countUpAnimFrame = requestAnimationFrame(update);
}

async function runCandidateFlowWithAnimation(from: string, to: string) {
  if (donutTimer) clearTimeout(donutTimer);
  isDonutLoading.value = true;
  startShufflingPercentages();

  const startTime = Date.now();
  try {
    await dashboardStore.fetchCandidateFlow(from, to);
  } finally {
    const elapsed = Date.now() - startTime;
    // Chờ tối thiểu 750ms để người dùng thấy rõ hiệu ứng xoay quỹ đạo và số nhảy loạn
    const remaining = Math.max(0, 750 - elapsed);
    donutTimer = setTimeout(() => {
      stopShufflingPercentages();
      isDonutLoading.value = false;
      const ob = candidateFlow.value.onboarding;
      if (ob) {
        animateDonutPercentages(ob.hiredPct, ob.onHoldPct, ob.declinedPct, ob.withdrewPct, 650);
      }
    }, remaining);
  }
}

const onFlowMonthChange = async () => {
  await runCandidateFlowWithAnimation(flowMonthFrom.value, flowMonthTo.value);
};

// Admin info
const adminName = computed(() => {
  const email = authStore.user?.email || '';
  if (!email) return 'QUẢN TRỊ VIÊN';
  const prefix = email.split('@')[0];
  return prefix.toUpperCase();
});
const adminEmail = computed(() => authStore.user?.email || 'admin@jobmatch.vn');

// ─────────────────────────────────────────────────────────────────────────────
// Real DB data qua Store (Quy trình ứng tuyển từ bảng applications)
// ─────────────────────────────────────────────────────────────────────────────
const candidateFlow = computed(() => {
  if (rawCandidateFlow.value) return rawCandidateFlow.value;
  return {
    applications: 0,
    interview: 0,
    screening: 0,
    onboarding: { withdrewPct: 0, onHoldPct: 0, hiredPct: 0, declinedPct: 0 },
    rawCounts: { pending: 0, viewed: 0, screening: 0, interview: 0, offered: 0, hired: 0, rejected: 0, withdrawn: 0, total: 0 },
    period: { from: '', to: '' },
  };
});

// 3. MONTHLY BAR CHART (Real DB qua Pinia Store: GET /admin/dashboard/monthly-hiring)
// val = tỷ lệ % tuyển thành công trong tháng; hires = số trúng tuyển; total = tổng apply
const monthlyChartData = computed(() => {
  const now = new Date();
  const currY = now.getFullYear();
  const currM = now.getMonth() + 1;
  const selYear = parseInt(activeYear.value, 10) || currY;

  if (rawMonthlyHiring.value?.months?.length) {
    return rawMonthlyHiring.value.months.map((b) => {
      const mNum = b.monthNumber || parseInt(b.month.replace(/\D/g, ''), 10);
      const isFuture = (selYear > currY) || (selYear === currY && mNum > currM);
      return {
        ...b,
        monthNumber: mNum,
        isFuture,
        val: isFuture ? 0 : (b.val || 0),
        hires: isFuture ? 0 : (b.hires || 0),
        total: isFuture ? 0 : (b.total || 0),
        active: !isFuture && !!b.active,
      };
    });
  }

  return Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const isFuture = (selYear > currY) || (selYear === currY && m > currM);
    return {
      month: `T${m}`,
      monthNumber: m,
      val: 0,
      hires: 0,
      total: 0,
      active: !isFuture && m === currM && selYear === currY,
      isFuture,
    };
  });
});

const monthlySummary = computed(() => {
  if (rawMonthlyHiring.value?.summary) {
    return rawMonthlyHiring.value.summary;
  }
  return {
    totalApplications: 0,
    totalHires: 0,
    averageHiringRate: 0,
    peakMonth: '—',
  };
});

// Bar chart: normalize to 0–100% height relative to max value (hoặc 100 nếu tất cả là 0)
const maxBarVal = computed(() => {
  const max = Math.max(...monthlyChartData.value.filter(b => !b.isFuture).map(b => b.val), 0);
  return max > 0 ? max : 100;
});

// 4. CANDIDATE LIST TABLE (Được nạp realtime qua Pinia Store: GET /admin/dashboard/candidate-list)

// 5. COMPANY DETAILS TABLE (Table: companies)
interface CompanyRow {
  id: string;
  name: string;
  location: string;
  email: string;
  designation: string;
  logoUrl?: string | null;
}
const companyDetailsList = ref<CompanyRow[]>([]);

// 6. INTERVIEW TIMELINE (Table: interviews — scheduledAt, interviewType, status)
interface ScheduleItem {
  id: string;
  timeSlot: string;
  timeRange: string;
  type: string;
  position: string;
  colorClass: string;
  candidateName: string;
  candidateAvatar: string | null;
  interviewerName: string;
  statusLabel: string;
}
const scheduleTimeline = ref<ScheduleItem[]>([]);
const scheduleLoading = ref(false);
const scheduleError = ref<string | null>(null);

function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateKey(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

const selectedInterviewDate = ref(toDateKey(new Date()));
const selectedDate = computed(() =>
  parseDateKey(selectedInterviewDate.value).toLocaleDateString('vi-VN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }),
);
const isSelectedDateToday = computed(
  () => selectedInterviewDate.value === toDateKey(new Date()),
);

const weekDays = computed(() => {
  const monday = parseDateKey(selectedInterviewDate.value);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return {
      dateKey: toDateKey(date),
      day: date.toLocaleDateString('vi-VN', { weekday: 'short' }),
      num: date.getDate(),
    };
  });
});

const selectedWeekNumber = computed(() => {
  const date = parseDateKey(selectedInterviewDate.value);
  date.setDate(date.getDate() + 4 - (date.getDay() || 7));
  const yearStart = new Date(date.getFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
});

const INTERVIEW_TIME_FORMAT = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function getInterviewTypeLabel(interviewType?: string | null): string {
  if (!interviewType) return 'Phỏng vấn';
  const labels: Record<string, string> = {
    screening: 'Phỏng vấn sơ loại',
    technical: 'Phỏng vấn kỹ thuật',
    coding: 'Phỏng vấn lập trình',
    system_design: 'Thiết kế hệ thống',
    hr: 'Phỏng vấn nhân sự',
    culture_fit: 'Phỏng vấn phù hợp văn hóa',
    panel: 'Phỏng vấn hội đồng',
    final: 'Phỏng vấn vòng cuối',
    other: 'Phỏng vấn',
  };
  return labels[interviewType] ?? `Phỏng vấn ${interviewType.replace(/_/g, ' ')}`;
}

function getInterviewStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: 'Chờ xác nhận',
    scheduled: 'Đã lên lịch',
    confirmed: 'Đã xác nhận',
    completed: 'Hoàn tất',
    reschedule_requested: 'Yêu cầu đổi lịch',
  };
  return labels[status] ?? status;
}

function toScheduleItem(interview: InterviewListItem): ScheduleItem {
  const start = new Date(interview.scheduledAt);
  const end = interview.durationMin === null
    ? null
    : new Date(start.getTime() + interview.durationMin * 60_000);
  const colorClass = /technical/i.test(interview.interviewType ?? '')
    ? 'bg-violet-50 border-violet-200 hover:border-violet-400'
    : 'bg-blue-50 border-blue-200 hover:border-blue-400';
  return {
    id: interview.id,
    timeSlot: INTERVIEW_TIME_FORMAT.format(start),
    timeRange: end
      ? `${INTERVIEW_TIME_FORMAT.format(start)} – ${INTERVIEW_TIME_FORMAT.format(end)}`
      : `${INTERVIEW_TIME_FORMAT.format(start)} · Chưa rõ thời lượng`,
    type: getInterviewTypeLabel(interview.interviewType),
    position: interview.jobTitle || 'Chưa có thông tin vị trí',
    colorClass,
    candidateName: interview.candidateName || interview.candidateEmail || 'Ứng viên',
    candidateAvatar: interview.candidateAvatar ?? null,
    interviewerName: interview.interviewerName || 'Chưa chỉ định người phỏng vấn',
    statusLabel: getInterviewStatusLabel(interview.status),
  };
}

async function fetchInterviewSchedule(dateKey = selectedInterviewDate.value) {
  scheduleLoading.value = true;
  scheduleError.value = null;
  const startDate = parseDateKey(dateKey);
  startDate.setHours(0, 0, 0, 0);
  const endDate = parseDateKey(dateKey);
  endDate.setHours(23, 59, 59, 999);

  try {
    const response = await interviewApi.list({
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      page: 1,
      limit: 100,
    });
    scheduleTimeline.value = response.data.data.rows
      .filter((interview) => interview.status !== 'cancelled')
      .map(toScheduleItem);
  } catch (error) {
    const apiError = error as {
      response?: { data?: { message?: string } };
      message?: string;
    };
    scheduleTimeline.value = [];
    scheduleError.value =
      apiError.response?.data?.message ??
      apiError.message ??
      'Không tải được lịch phỏng vấn.';
  } finally {
    scheduleLoading.value = false;
  }
}



// ─────────────────────────────────────────────────────────────────────────────
// Helpers (Search filter & Export CSV)
// ─────────────────────────────────────────────────────────────────────────────
const normalizedSearch = computed(() => searchQuery.value.trim().toLowerCase());

const filteredCandidates = computed(() => {
  const q = normalizedSearch.value;
  if (!q) return candidateList.value;
  return candidateList.value.filter((c) =>
    [c.name, c.role, c.companyName, c.status].some((v) => v?.toLowerCase().includes(q)),
  );
});

const filteredCompanies = computed(() => {
  const q = normalizedSearch.value;
  if (!q) return companyDetailsList.value;
  return companyDetailsList.value.filter((c) =>
    [c.name, c.email, c.location, c.designation].some((v) => v?.toLowerCase().includes(q)),
  );
});

const escapeCsv = (val: string) => `"${String(val ?? '').replace(/"/g, '""')}"`;

const exportCompaniesCsv = () => {
  const rows = filteredCompanies.value;
  if (rows.length === 0) return;
  const header = ['Tên doanh nghiệp', 'Email liên hệ', 'Lĩnh vực', 'Địa chỉ'];
  const lines = [
    header.map(escapeCsv).join(','),
    ...rows.map((c) => [c.name, c.email, c.designation, c.location].map(escapeCsv).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `doanh-nghiep-doi-tac-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

// Donut SVG helpers (chu vi chính xác = 2π × r với r=13)
const DONUT_RADIUS = 13;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS; // ~81.6814

function donutSegments(pcts: number[]) {
  const total = pcts.reduce((sum, p) => sum + (Number.isFinite(p) ? p : 0), 0);
  if (total <= 0) {
    return pcts.map(() => ({ dasharray: `0 ${DONUT_CIRCUMFERENCE.toFixed(3)}`, offset: 0 }));
  }

  let currentOffset = 0;
  return pcts.map((pct) => {
    const validPct = Math.max(0, Number.isFinite(pct) ? pct : 0);
    // Tính chiều dài cung theo đúng tỷ lệ phần trăm trên chu vi thực của hình tròn
    const segLength = (validPct / total) * DONUT_CIRCUMFERENCE;
    const seg = {
      dasharray: `${segLength.toFixed(3)} ${(DONUT_CIRCUMFERENCE - segLength).toFixed(3)}`,
      offset: -Number(currentOffset.toFixed(3)),
    };
    currentOffset += segLength;
    return seg;
  });
}

const currentDonutSegs = computed(() => {
  const f = candidateFlow.value?.onboarding || { withdrewPct: 0, onHoldPct: 0, hiredPct: 0, declinedPct: 0 };
  return donutSegments([f.withdrewPct, f.onHoldPct, f.hiredPct, f.declinedPct]);
});

// Phân đoạn hiển thị: khi đang tải thì là 4 viên màu chạy đuổi nhau, khi xong thì dãn ra thành biểu đồ
const renderedDonutSegs = computed(() => {
  if (isDonutLoading.value) {
    const arcLen = 10;
    const step = DONUT_CIRCUMFERENCE / 4; // ~20.42
    return [
      { dasharray: `${arcLen} ${(DONUT_CIRCUMFERENCE - arcLen).toFixed(3)}`, offset: 0 },
      { dasharray: `${arcLen} ${(DONUT_CIRCUMFERENCE - arcLen).toFixed(3)}`, offset: -Number(step.toFixed(3)) },
      { dasharray: `${arcLen} ${(DONUT_CIRCUMFERENCE - arcLen).toFixed(3)}`, offset: -Number((step * 2).toFixed(3)) },
      { dasharray: `${arcLen} ${(DONUT_CIRCUMFERENCE - arcLen).toFixed(3)}`, offset: -Number((step * 3).toFixed(3)) },
    ];
  }
  return currentDonutSegs.value;
});

// ─────────────────────────────────────────────────────────────────────────────
// Actions & Data fetching (qua Pinia Store)
// ─────────────────────────────────────────────────────────────────────────────
const fetchRealBackendData = async () => {
  loading.value = true;
  try {
    await Promise.allSettled([
      dashboardStore.fetchHeaderKpi(),
      runCandidateFlowWithAnimation(flowMonthFrom.value, flowMonthTo.value),
      dashboardStore.fetchMonthlyHiring(parseInt(activeYear.value, 10)),
      dashboardStore.fetchCandidateList(activeCandidatePeriod.value, 10),
      fetchInterviewSchedule(),
      adminCompanyApi.list({ limit: 10 }).then((res) => {
        companyDetailsList.value = (res.data ?? []).slice(0, 9).map((c: any) => {
          const address = c.address as Record<string, unknown> | null;
          const location = [
            address?.detail,
            address?.district,
            address?.city,
          ]
            .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
            .join(', ');
          return {
            id: c.id,
            name: c.name,
            location: location || '—',
            email: c.email || '—',
            designation: c.industry || '—',
            logoUrl: c.logoUrl || null,
          };
        });
      }).catch((error: unknown) => {
        companyDetailsList.value = [];
        const message = error instanceof Error ? error.message : 'Lỗi không xác định';
        toast.error(`Không tải được danh sách công ty: ${message}`);
      }),
    ]);
  } catch (err) {
    console.warn('[Dashboard] Failed to load dashboard data:', err);
  } finally {
    loading.value = false;
  }
};

watch(
  () => candidateFlow.value.onboarding,
  (newVal) => {
    if (!isDonutLoading.value && newVal) {
      animateDonutPercentages(newVal.hiredPct, newVal.onHoldPct, newVal.declinedPct, newVal.withdrewPct, 750);
    }
  },
  { deep: true }
);

watch(selectedInterviewDate, (dateKey) => {
  void fetchInterviewSchedule(dateKey);
});

onMounted(() => { fetchRealBackendData(); });
onUnmounted(() => {
  if (donutTimer) clearTimeout(donutTimer);
  if (countUpAnimFrame) cancelAnimationFrame(countUpAnimFrame);
  stopShufflingPercentages();
});
</script>

<template>
  <!-- Dashboard V2: page content only — AdminLayout bên ngoài đã có sidebar rồi -->
  <div class="flex flex-col bg-[#f4f6fb] font-sans text-[#1e293b] select-none" style="min-height: calc(100vh - 0px);">

    <!-- wrapper nội dung chính (header + body) -->
    <div class="flex-1 flex flex-col min-w-0">

      <!-- ─────────────────────────── TOP BAR ─────────────────────────── -->
      <header class="bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between gap-4 shadow-[0_1px_6px_rgba(0,0,0,0.04)] z-20">
        <!-- Greeting -->
        <div>
          <h1 class="text-xl font-black text-[#192a56] tracking-tight leading-tight">
            XIN CHÀO, {{ adminName }} 👋
          </h1>
          <p class="text-xs text-slate-500 font-medium mt-0.5">Đây là tổng quan hệ thống JobMatch VN hôm nay</p>
        </div>

        <!-- Search -->
        <div class="flex-1 max-w-sm relative hidden md:block">
          <Search class="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="Tìm kiếm ứng viên, tin tuyển, công ty..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2 text-xs font-medium text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition"
          />
        </div>

        <!-- Right controls -->
        <div class="flex items-center gap-2.5">
          <!-- Refresh -->
          <button
            type="button"
            :disabled="loading"
            class="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-blue-600 transition disabled:opacity-50"
            @click="fetchRealBackendData"
          >
            <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': loading }" />
          </button>

          <!-- Notifications -->
          <button
            type="button"
            title="Xem thông báo & cảnh báo"
            class="h-9 w-9 rounded-xl bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-500 hover:text-blue-600 transition relative"
            @click="router.push('/admin/notifications')"
          >
            <Bell class="h-4 w-4" />
            <span
              v-if="headerStats && headerStats.pendingActions > 0"
              class="absolute top-1.5 right-1.5 h-2 w-2 bg-rose-500 rounded-full border-2 border-white"
            />
          </button>

          <!-- Admin avatar pill -->
          <div class="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 cursor-pointer hover:border-slate-300 transition">
            <div class="h-7 w-7 rounded-lg bg-[#192a56] flex items-center justify-center text-white text-xs font-black shrink-0">
              {{ adminName.charAt(0) }}
            </div>
            <div class="text-left hidden sm:block">
              <p class="text-xs font-bold text-slate-800 leading-none">{{ adminName }}</p>
              <p class="text-[11px] text-slate-500 mt-0.5 truncate max-w-[120px]">{{ adminEmail }}</p>
            </div>
            <ChevronDown class="h-3.5 w-3.5 text-slate-400 hidden sm:block" />
          </div>
        </div>
      </header>

      <!-- ─────────────────────────── BODY ─────────────────────────── -->
      <div class="flex flex-1 min-h-0">

        <!-- ═══════════ MAIN LEFT AREA ═══════════ -->
        <div class="flex-1 min-w-0 p-5 space-y-5 overflow-y-auto">

            <!-- ── ROW 1: 4 KPI CARDS ── -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">

              <!-- Card 1: Total Users -->
              <div
                class="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] cursor-pointer group hover:shadow-md hover:-translate-y-0.5 transition-all"
                @click="router.push('/admin/users')"
              >
                <div class="flex items-center justify-between mb-3">
                  <span class="text-sm font-bold text-slate-600">Tổng người dùng</span>
                  <div class="h-9 w-9 rounded-xl bg-blue-50 flex items-center justify-center">
                    <Users class="h-4.5 w-4.5 text-blue-600" />
                  </div>
                </div>
                <div class="text-3xl font-black text-slate-900 tracking-tight mb-1">
                  {{ headerStatsLoaded ? headerStats.totalUsers.toLocaleString('vi-VN') : '—' }}
                </div>
                <div class="text-xs text-slate-500 font-medium">
                  {{ headerStatsLoaded ? `${headerStats.activeUsers.toLocaleString('vi-VN')} đang hoạt động` : 'Chưa tải được số liệu' }}
                </div>
                <div v-if="headerStatsLoaded" class="flex items-center gap-1 mt-3 pt-3 border-t border-slate-50">
                  <span
                    class="inline-flex items-center gap-0.5 text-xs font-bold"
                    :class="headerStats.totalUsersGrowth > 0 ? 'text-emerald-600' : headerStats.totalUsersGrowth < 0 ? 'text-rose-500' : 'text-slate-400'"
                  >
                    <ArrowUpRight v-if="headerStats.totalUsersGrowth > 0" class="h-3.5 w-3.5" />
                    <ArrowDownRight v-else-if="headerStats.totalUsersGrowth < 0" class="h-3.5 w-3.5" />
                    <ArrowRight v-else class="h-3.5 w-3.5" />
                    {{ headerStats.totalUsersGrowth > 0 ? '+' : '' }}{{ headerStats.totalUsersGrowth }}%
                  </span>
                  <span class="text-xs text-slate-400">so với tháng trước</span>
                </div>
                <div v-else class="mt-3 border-t border-slate-50 pt-3 text-xs text-slate-400">Không có số liệu</div>
              </div>

              <!-- Card 2: Companies -->
              <div
                class="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] cursor-pointer group hover:shadow-md hover:-translate-y-0.5 transition-all"
                @click="router.push('/admin/companies')"
              >
                <div class="flex items-center justify-between mb-3">
                  <span class="text-sm font-bold text-slate-600">Doanh nghiệp</span>
                  <div class="h-9 w-9 rounded-xl bg-violet-50 flex items-center justify-center">
                    <Building2 class="h-4.5 w-4.5 text-violet-600" />
                  </div>
                </div>
                <div class="text-3xl font-black text-slate-900 tracking-tight mb-1">
                  {{ headerStatsLoaded ? headerStats.totalCompanies : '—' }}
                </div>
                <div class="text-xs text-slate-500 font-medium">Đơn vị tuyển dụng</div>
                <div v-if="headerStatsLoaded" class="flex items-center gap-1 mt-3 pt-3 border-t border-slate-50">
                  <span
                    class="inline-flex items-center gap-0.5 text-xs font-bold"
                    :class="headerStats.companiesGrowth > 0 ? 'text-emerald-600' : headerStats.companiesGrowth < 0 ? 'text-rose-500' : 'text-slate-400'"
                  >
                    <ArrowUpRight v-if="headerStats.companiesGrowth > 0" class="h-3.5 w-3.5" />
                    <ArrowDownRight v-else-if="headerStats.companiesGrowth < 0" class="h-3.5 w-3.5" />
                    <ArrowRight v-else class="h-3.5 w-3.5" />
                    {{ headerStats.companiesGrowth > 0 ? '+' : '' }}{{ headerStats.companiesGrowth }}%
                  </span>
                  <span class="text-xs text-slate-400">so với tháng trước</span>
                </div>
                <div v-else class="mt-3 border-t border-slate-50 pt-3 text-xs text-slate-400">Không có số liệu</div>
              </div>

              <!-- Card 3: Open Positions -->
              <div
                class="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] cursor-pointer group hover:shadow-md hover:-translate-y-0.5 transition-all"
                @click="router.push('/admin/jobs')"
              >
                <div class="flex items-center justify-between mb-3">
                  <span class="text-sm font-bold text-slate-600">Tin đang tuyển</span>
                  <div class="h-9 w-9 rounded-xl bg-emerald-50 flex items-center justify-center">
                    <Briefcase class="h-4.5 w-4.5 text-emerald-600" />
                  </div>
                </div>
                <div class="text-3xl font-black text-slate-900 tracking-tight mb-1">
                  {{ headerStatsLoaded ? headerStats.openJobs : '—' }}
                </div>
                <div class="text-xs text-amber-600 font-bold">
                  {{ headerStatsLoaded ? `${headerStats.urgentJobs} vị trí tuyển gấp` : 'Chưa tải được số liệu' }}
                </div>
                <div v-if="headerStatsLoaded" class="flex items-center gap-1 mt-3 pt-3 border-t border-slate-50">
                  <span
                    class="inline-flex items-center gap-0.5 text-xs font-bold"
                    :class="headerStats.jobsGrowth > 0 ? 'text-emerald-600' : headerStats.jobsGrowth < 0 ? 'text-rose-500' : 'text-slate-400'"
                  >
                    <ArrowUpRight v-if="headerStats.jobsGrowth > 0" class="h-3.5 w-3.5" />
                    <ArrowDownRight v-else-if="headerStats.jobsGrowth < 0" class="h-3.5 w-3.5" />
                    <ArrowRight v-else class="h-3.5 w-3.5" />
                    {{ headerStats.jobsGrowth > 0 ? '+' : '' }}{{ headerStats.jobsGrowth }}%
                  </span>
                  <span class="text-xs text-slate-400">so với tháng trước</span>
                </div>
                <div v-else class="mt-3 border-t border-slate-50 pt-3 text-xs text-slate-400">Không có số liệu</div>
              </div>

              <!-- Card 4: Pending Actions -->
              <div
                class="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] cursor-pointer group hover:shadow-md hover:-translate-y-0.5 transition-all"
                @click="router.push('/admin/jobs')"
              >
                <div class="flex items-center justify-between mb-3">
                  <span class="text-sm font-bold text-slate-600">Cần xử lý</span>
                  <div class="h-9 w-9 rounded-xl bg-rose-50 flex items-center justify-center">
                    <AlertTriangle class="h-4.5 w-4.5 text-rose-500" />
                  </div>
                </div>
                <div class="text-3xl font-black text-slate-900 tracking-tight mb-1">
                  {{ headerStatsLoaded ? headerStats.pendingActions : '—' }}
                </div>
                <div class="text-xs text-slate-500 font-medium">
                  {{ headerStatsLoaded ? `${headerStats.pendingJobs} duyệt · ${headerStats.aiFlaggedJobs} AI flag` : 'Chưa tải được số liệu' }}
                </div>
                <div v-if="headerStatsLoaded" class="flex items-center gap-1 mt-3 pt-3 border-t border-slate-50">
                  <span
                    class="inline-flex items-center gap-0.5 text-xs font-bold"
                    :class="headerStats.actionsGrowth < 0 ? 'text-emerald-600' : headerStats.actionsGrowth > 0 ? 'text-rose-500' : 'text-slate-400'"
                  >
                    <ArrowDownRight v-if="headerStats.actionsGrowth < 0" class="h-3.5 w-3.5" />
                    <ArrowUpRight v-else-if="headerStats.actionsGrowth > 0" class="h-3.5 w-3.5" />
                    <ArrowRight v-else class="h-3.5 w-3.5" />
                    {{ headerStats.actionsGrowth > 0 ? '+' : '' }}{{ headerStats.actionsGrowth }}%
                  </span>
                  <span class="text-xs text-slate-400">so với tuần trước</span>
                </div>
                <div v-else class="mt-3 border-t border-slate-50 pt-3 text-xs text-slate-400">Không có số liệu</div>
              </div>

            </div>
            <!-- /ROW 1 -->

            <!-- ── ROW 2: CANDIDATE FLOW + BAR CHART ── -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">

              <!-- CANDIDATE FLOW PANEL -->
              <div class="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] relative">
                <!-- Loading overlay (chỉ hiện khi loading ngầm không dùng animation donut) -->
                <div v-if="flowLoading && !isDonutLoading" class="absolute inset-0 bg-white/70 backdrop-blur-[1px] rounded-2xl flex items-center justify-center z-10">
                  <RefreshCw class="h-5 w-5 text-indigo-500 animate-spin" />
                </div>

                <!-- Panel header -->
                <div class="flex items-center justify-between mb-4 gap-2">
                  <h2 class="text-base font-black text-slate-900 tracking-tight whitespace-nowrap shrink-0">Quy trình Ứng tuyển</h2>
                  <!-- Segmented Date Range Picker (Bỏ chữ Từ/Đến, mũi tên nổi bật không bao giờ bị vỡ dòng) -->
                  <div class="inline-flex items-center bg-slate-50 hover:bg-slate-100/90 p-1 rounded-xl border border-slate-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)] text-xs transition-all shrink-0">
                    <!-- Icon Calendar -->
                    <div class="flex items-center gap-1 pl-1.5 pr-1 text-slate-400 shrink-0">
                      <Calendar class="h-3.5 w-3.5 text-indigo-500" />
                    </div>

                    <!-- Dropdown Từ Tháng -->
                    <div class="relative">
                      <button
                        type="button"
                        class="flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg shadow-xs border border-slate-200/80 font-bold text-slate-700 hover:text-indigo-600 hover:border-indigo-200 transition whitespace-nowrap text-xs"
                      >
                        <span class="whitespace-nowrap">{{ flowMonthFrom }}</span>
                        <ChevronDown class="h-3 w-3 text-slate-400 shrink-0" />
                      </button>
                      <select
                        v-model="flowMonthFrom"
                        class="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        @change="onFlowMonthChange"
                      >
                        <option v-for="m in availableMonths" :key="'from-' + m" :value="m">{{ m }}</option>
                      </select>
                    </div>

                    <!-- Mũi tên nổi bật -->
                    <div class="px-1.5 text-indigo-500 flex items-center justify-center shrink-0">
                      <ArrowRight class="h-3.5 w-3.5 stroke-[2.5]" />
                    </div>

                    <!-- Dropdown Đến Tháng -->
                    <div class="relative">
                      <button
                        type="button"
                        class="flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg shadow-xs border border-slate-200/80 font-bold text-slate-700 hover:text-indigo-600 hover:border-indigo-200 transition whitespace-nowrap text-xs"
                      >
                        <span class="whitespace-nowrap">{{ flowMonthTo }}</span>
                        <ChevronDown class="h-3 w-3 text-slate-400 shrink-0" />
                      </button>
                      <select
                        v-model="flowMonthTo"
                        class="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        @change="onFlowMonthChange"
                      >
                        <option v-for="m in availableMonths" :key="'to-' + m" :value="m">{{ m }}</option>
                      </select>
                    </div>
                  </div>
                </div>

                <!-- Candidate flow row (4 cột chia đều 25% - chuẩn giao diện không bao giờ bị tràn/xuống dòng) -->
                <div
                  class="grid grid-cols-4 gap-2 sm:gap-3 items-center pt-2 transition-opacity duration-300"
                  :class="isDonutLoading ? 'opacity-85' : 'opacity-100'"
                >
                  <!-- 1. Ứng tuyển -->
                  <div>
                    <p class="text-xs text-slate-500 font-bold uppercase tracking-wider mb-1.5 whitespace-nowrap">Ứng tuyển</p>
                    <p class="text-3xl font-black text-slate-900 tracking-tight">{{ candidateFlow.applications }}</p>
                    <p class="text-xs text-slate-500 mt-1 font-medium whitespace-nowrap">Hồ sơ nộp</p>
                  </div>

                  <!-- 2. Sàng lọc -->
                  <div>
                    <p class="text-xs text-slate-500 font-bold uppercase tracking-wider mb-1.5 whitespace-nowrap">Sàng lọc</p>
                    <p class="text-3xl font-black text-slate-900 tracking-tight">{{ candidateFlow.screening }}</p>
                    <p class="text-xs text-slate-500 mt-1 font-medium whitespace-nowrap">Đạt chuẩn</p>
                  </div>

                  <!-- 3. Phỏng vấn -->
                  <div>
                    <p class="text-xs text-slate-500 font-bold uppercase tracking-wider mb-1.5 whitespace-nowrap">Phỏng vấn</p>
                    <p class="text-3xl font-black text-slate-900 tracking-tight">{{ candidateFlow.interview }}</p>
                    <p class="text-xs text-slate-500 mt-1 font-medium whitespace-nowrap">Vào phỏng vấn</p>
                  </div>

                  <!-- 4. Onboarding Donut & Legend -->
                  <div class="flex flex-col items-center">
                    <!-- Donut Container with unified 4-color orbit & expand animation -->
                    <div class="relative w-16 h-16 flex items-center justify-center">
                      <svg
                        viewBox="0 0 36 36"
                        class="w-full h-full -rotate-90 transition-transform duration-700 ease-out"
                        :class="{ 'animate-donut-orbit': isDonutLoading }"
                      >
                        <!-- Background track -->
                        <circle cx="18" cy="18" r="13" fill="none" stroke="#f1f5f9" stroke-width="5.5" />

                        <!-- Withdrew (blue) -->
                        <circle
                          cx="18" cy="18" r="13" fill="none"
                          stroke="#3b82f6" stroke-width="5.5"
                          :stroke-dasharray="renderedDonutSegs[0].dasharray"
                          :stroke-dashoffset="renderedDonutSegs[0].offset"
                          :stroke-linecap="isDonutLoading ? 'round' : 'butt'"
                          class="donut-segment"
                        />
                        <!-- On hold (amber) -->
                        <circle
                          cx="18" cy="18" r="13" fill="none"
                          stroke="#f59e0b" stroke-width="5.5"
                          :stroke-dasharray="renderedDonutSegs[1].dasharray"
                          :stroke-dashoffset="renderedDonutSegs[1].offset"
                          :stroke-linecap="isDonutLoading ? 'round' : 'butt'"
                          class="donut-segment"
                        />
                        <!-- Hired (green) -->
                        <circle
                          cx="18" cy="18" r="13" fill="none"
                          stroke="#22c55e" stroke-width="5.5"
                          :stroke-dasharray="renderedDonutSegs[2].dasharray"
                          :stroke-dashoffset="renderedDonutSegs[2].offset"
                          :stroke-linecap="isDonutLoading ? 'round' : 'butt'"
                          class="donut-segment"
                        />
                        <!-- Declined (red) -->
                        <circle
                          cx="18" cy="18" r="13" fill="none"
                          stroke="#ef4444" stroke-width="5.5"
                          :stroke-dasharray="renderedDonutSegs[3].dasharray"
                          :stroke-dashoffset="renderedDonutSegs[3].offset"
                          :stroke-linecap="isDonutLoading ? 'round' : 'butt'"
                          class="donut-segment"
                        />
                      </svg>
                    </div>

                    <!-- Legend (English to match Candidate List table statuses below) -->
                    <div
                      class="text-[11px] sm:text-[11.5px] space-y-1 text-slate-700 w-full max-w-[125px] mt-2"
                    >
                      <div class="flex items-center justify-between">
                        <span class="flex items-center gap-1.5 font-medium text-slate-700">
                          <span class="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                          Hired
                        </span>
                        <span class="font-bold text-slate-900 text-xs font-mono tabular-nums ml-1.5">{{ displayedHiredPct }}%</span>
                      </div>
                      <div class="flex items-center justify-between">
                        <span class="flex items-center gap-1.5 font-medium text-slate-700">
                          <span class="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
                          On hold
                        </span>
                        <span class="font-bold text-slate-900 text-xs font-mono tabular-nums ml-1.5">{{ displayedOnHoldPct }}%</span>
                      </div>
                      <div class="flex items-center justify-between">
                        <span class="flex items-center gap-1.5 font-medium text-slate-700">
                          <span class="h-2 w-2 rounded-full bg-rose-500 shrink-0" />
                          Declined
                        </span>
                        <span class="font-bold text-slate-900 text-xs font-mono tabular-nums ml-1.5">{{ displayedDeclinedPct }}%</span>
                      </div>
                      <div class="flex items-center justify-between">
                        <span class="flex items-center gap-1.5 font-medium text-slate-700">
                          <span class="h-2 w-2 rounded-full bg-blue-500 shrink-0" />
                          Withdrew
                        </span>
                        <span class="font-bold text-slate-900 text-xs font-mono tabular-nums ml-1.5">{{ displayedWithdrewPct }}%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <!-- /CANDIDATE FLOW -->

              <!-- MONTHLY BAR CHART -->
              <div class="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)]">
                <!-- Panel header -->
                <div class="flex items-center justify-between mb-1">
                  <div>
                    <h2 class="text-base font-black text-slate-900 tracking-tight">Tỷ lệ Tuyển dụng</h2>
                    <p class="text-xs text-slate-500 mt-0.5">
                      Trúng tuyển:
                      <strong class="text-slate-800">{{ monthlySummary.totalHires }}</strong>
                      ({{ monthlySummary.averageHiringRate }}%) · Tổng nộp:
                      <strong class="text-slate-800">{{ monthlySummary.totalApplications.toLocaleString() }}</strong>
                      hồ sơ
                    </p>
                  </div>
                  <!-- Dropdown Năm -->
                  <div class="relative inline-flex items-center">
                    <button
                      type="button"
                      class="flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:border-indigo-200 hover:text-indigo-600 transition-all duration-200"
                    >
                      <Calendar class="h-3.5 w-3.5 text-indigo-500" />
                      <span>Năm {{ activeYear }}</span>
                      <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
                    </button>
                    <select
                      v-model="activeYear"
                      class="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      @change="onYearChange"
                    >
                      <option v-for="y in availableYears" :key="y" :value="y">Năm {{ y }}</option>
                    </select>
                  </div>
                </div>

                <!-- Chart area -->
                <div class="relative mt-4" style="height: 160px;">
                  <!-- Y-axis labels -->
                  <div class="absolute left-0 top-0 bottom-6 flex flex-col justify-between text-[10px] text-slate-400 font-mono select-none pointer-events-none" style="width: 28px;">
                    <span>100%</span>
                    <span>80%</span>
                    <span>60%</span>
                    <span>40%</span>
                    <span>20%</span>
                  </div>

                  <!-- Grid lines -->
                  <div class="absolute left-8 right-0 top-0 bottom-6 flex flex-col justify-between pointer-events-none">
                    <div v-for="i in 5" :key="i" class="border-t border-slate-100 w-full" />
                  </div>

                  <!-- Bars -->
                  <div
                    class="absolute left-8 right-0 bottom-6 top-0 flex items-stretch justify-between"
                    @mouseleave="hoveredBar = null"
                  >
                    <div
                      v-for="bar in monthlyChartData"
                      :key="bar.month"
                      class="flex-1 h-full flex flex-col justify-end items-center px-0.5 relative"
                      :class="bar.isFuture ? 'cursor-default select-none' : 'cursor-pointer'"
                      @mouseenter="bar.isFuture ? (hoveredBar = null) : (hoveredBar = bar.month)"
                      @click="!bar.isFuture && (hoveredBar = bar.month)"
                    >
                      <!-- Tooltip -->
                      <div
                        v-if="!bar.isFuture && hoveredBar === bar.month"
                        class="absolute -top-12 left-1/2 -translate-x-1/2 z-20 bg-[#192a56] text-white text-[11px] font-bold px-3 py-2 rounded-xl shadow-lg whitespace-nowrap pointer-events-none select-none"
                      >
                        <div>Trúng: <strong>{{ bar.hires }}</strong> ({{ bar.val }}%)</div>
                        <div>Tổng: <strong>{{ bar.total }}</strong> đơn</div>
                        <div class="absolute left-1/2 -translate-x-1/2 top-full w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-[#192a56]" />
                      </div>

                      <!-- Bar column -->
                      <div class="w-full flex items-end" style="height: 112px;">
                        <div
                          v-if="!bar.isFuture"
                          class="w-full rounded-t-md transition-all duration-500 ease-out"
                          :class="bar.active
                            ? 'bg-[#192a56]'
                            : hoveredBar === bar.month
                              ? 'bg-[#2d4a9e]'
                              : 'bg-slate-200 group-hover:bg-slate-300'"
                          :style="{ height: bar.val > 0 ? `${(bar.val / maxBarVal) * 100}%` : (bar.total > 0 ? '4px' : '2px') }"
                        />
                      </div>

                      <!-- Month label -->
                      <span
                        class="text-[10.5px] mt-1.5 font-bold transition-colors"
                        :class="bar.isFuture ? 'text-slate-300 cursor-default select-none' : (bar.active || hoveredBar === bar.month ? 'text-[#192a56]' : 'text-slate-500')"
                      >{{ bar.month }}</span>
                    </div>
                  </div>

                  <!-- X axis line -->
                  <div class="absolute left-8 right-0 bottom-6 h-px bg-slate-200 pointer-events-none" />
                </div>
              </div>
              <!-- /BAR CHART -->

            </div>
            <!-- /ROW 2 -->

            <!-- ── ROW 3: CANDIDATE LIST + COMPANY DETAILS (Cân xứng 50% - 50% không bị tràn viền) ── -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">

              <!-- CANDIDATE LIST (50%) -->
              <div class="bg-white rounded-2xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col">
                <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
                  <h2 class="text-base font-black text-slate-900 tracking-tight">Danh sách Ứng viên</h2>
                  <div class="flex items-center gap-3">
                    <!-- Dropdown Bộ lọc thời gian -->
                    <div class="relative inline-flex items-center">
                      <button
                        type="button"
                        class="flex items-center gap-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:border-indigo-200 hover:text-indigo-600 transition-all duration-200"
                      >
                        <Clock class="h-3.5 w-3.5 text-indigo-500" />
                        <span>{{ activeCandidatePeriod }}</span>
                        <ChevronDown class="h-3.5 w-3.5 text-slate-400" />
                      </button>
                      <select
                        v-model="activeCandidatePeriod"
                        class="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                        @change="onCandidatePeriodChange"
                      >
                        <option v-for="p in availableCandidatePeriods" :key="p" :value="p">{{ p }}</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      class="text-xs font-bold text-[#192a56] hover:underline whitespace-nowrap"
                      @click="router.push('/admin/applications')"
                    >
                      Xem tất cả
                    </button>
                  </div>
                </div>

                <div class="overflow-x-auto min-h-[240px] relative flex-1">
                  <!-- Loading overlay -->
                  <div
                    v-if="candidatesLoading"
                    class="absolute inset-0 bg-white/70 backdrop-blur-[1px] flex items-center justify-center z-10"
                  >
                    <RefreshCw class="h-5 w-5 text-indigo-500 animate-spin" />
                  </div>

                  <table class="w-full table-fixed text-sm">
                    <thead>
                      <tr class="border-b border-slate-100 text-xs text-slate-400 font-bold uppercase tracking-wider">
                        <th class="text-left pl-5 pr-2 py-3">Ứng viên</th>
                        <th class="text-center px-2 py-3 w-[105px]">Trạng thái</th>
                        <th class="text-right pr-5 pl-2 py-3 w-[110px]">Ngày</th>
                      </tr>
                    </thead>
                    <tbody>
                      <!-- Empty state -->
                      <tr v-if="!candidatesLoading && filteredCandidates.length === 0">
                        <td colspan="3" class="px-5 py-12 text-center text-slate-400">
                          <div class="flex flex-col items-center justify-center gap-2">
                            <Clock class="h-7 w-7 text-slate-300 stroke-[1.5]" />
                            <span class="text-sm font-medium">
                              {{ normalizedSearch ? `Không tìm thấy ứng viên khớp "${searchQuery}"` : `Không có ứng viên nào trong ${activeCandidatePeriod.toLowerCase()}` }}
                            </span>
                          </div>
                        </td>
                      </tr>

                      <!-- Dynamic Candidate Rows from Real DB -->
                      <tr
                        v-for="cand in filteredCandidates"
                        :key="cand.id"
                        class="border-b border-slate-50 hover:bg-slate-50/70 transition cursor-pointer group"
                        @click="router.push('/admin/applications')"
                      >
                        <td class="pl-5 pr-2 py-3">
                          <div class="flex items-center gap-3 min-w-0">
                            <img
                              v-if="cand.avatarUrl"
                              :src="cand.avatarUrl"
                              :alt="cand.name"
                              class="h-8 w-8 rounded-full object-cover shrink-0 border border-slate-100 shadow-xs"
                            />
                            <div
                              v-else
                              class="h-8 w-8 rounded-full flex items-center justify-center text-white text-xs font-black shrink-0 shadow-xs"
                              :style="{ backgroundColor: getAvatarColor(cand.name || cand.id) }"
                            >
                              {{ (cand.name || 'U').charAt(0).toUpperCase() }}
                            </div>
                            <div class="min-w-0 flex-1">
                              <div class="flex items-center gap-1.5 min-w-0">
                                <p class="font-bold text-slate-900 text-sm leading-tight truncate group-hover:text-indigo-600 transition-colors" :title="cand.name">
                                  {{ cand.name }}
                                </p>
                                <span
                                  v-if="cand.aiMatchScore"
                                  class="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 text-emerald-700 bg-emerald-50 rounded border border-emerald-200/60 shrink-0"
                                  :title="`Độ tương thích AI: ${cand.aiMatchScore}%`"
                                >
                                  {{ cand.aiMatchScore }}% AI
                                </span>
                              </div>
                              <p class="text-xs text-slate-500 mt-0.5 truncate flex items-center gap-1" :title="`${cand.role} · ${cand.companyName}`">
                                <span class="text-slate-600 truncate">{{ cand.role }}</span>
                                <span class="text-slate-300 shrink-0">·</span>
                                <span class="font-semibold text-indigo-600 truncate shrink-0 max-w-[130px]">{{ cand.companyName }}</span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td class="px-2 py-3 text-center whitespace-nowrap">
                          <span
                            class="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border"
                            :class="{
                              'bg-emerald-50 text-emerald-700 border-emerald-200/60': cand.status === 'Hired',
                              'bg-rose-50 text-rose-600 border-rose-200/60': cand.status === 'Rejected',
                              'bg-blue-50 text-blue-700 border-blue-200/60': cand.status === 'Screening',
                              'bg-violet-50 text-violet-700 border-violet-200/60': cand.status === 'Interview',
                              'bg-teal-50 text-teal-700 border-teal-200/60': cand.status === 'Offered',
                              'bg-amber-50 text-amber-700 border-amber-200/60': cand.status === 'Pending',
                              'bg-slate-100 text-slate-600 border-slate-200/60': cand.status === 'Withdrawn',
                            }"
                          >
                            <Check v-if="cand.status === 'Hired'" class="h-3 w-3 stroke-[2.5]" />
                            <XCircle v-else-if="cand.status === 'Rejected'" class="h-3 w-3 stroke-[2.5]" />
                            {{ cand.status }}
                          </span>
                        </td>
                        <td class="pr-5 pl-2 py-3 text-right text-xs text-slate-500 font-medium whitespace-nowrap tabular-nums">
                          {{ cand.date }}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              <!-- /CANDIDATE LIST -->

              <!-- COMPANY DETAILS (50%) -->
              <div class="bg-white rounded-2xl border border-slate-100 shadow-[0_2px_12px_rgba(0,0,0,0.04)] overflow-hidden flex flex-col">
                <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
                  <h2 class="text-base font-black text-slate-900 tracking-tight">Doanh nghiệp Đối tác</h2>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      :disabled="filteredCompanies.length === 0"
                      class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl hover:bg-slate-100 transition shadow-[0_1px_2px_rgba(0,0,0,0.02)] disabled:opacity-40"
                      @click="exportCompaniesCsv"
                    >
                      <Download class="h-3.5 w-3.5 text-slate-500" /> Export
                    </button>
                    <button
                      type="button"
                      class="text-xs font-bold text-[#192a56] hover:underline"
                      @click="router.push('/admin/companies')"
                    >Xem tất cả</button>
                  </div>
                </div>

                <div class="divide-y divide-slate-100/80 overflow-y-auto flex-1 min-h-[240px]">
                  <!-- Empty state -->
                  <div v-if="filteredCompanies.length === 0" class="px-5 py-12 text-center text-slate-400">
                    <Building2 class="h-7 w-7 text-slate-300 stroke-[1.5] mx-auto mb-2" />
                    <span class="text-sm font-medium">
                      {{ normalizedSearch ? `Không tìm thấy doanh nghiệp khớp "${searchQuery}"` : 'Chưa có doanh nghiệp đối tác' }}
                    </span>
                  </div>

                  <!-- Dynamic Company Row Cards -->
                  <div
                    v-for="comp in filteredCompanies"
                    :key="comp.id"
                    class="px-5 py-3 hover:bg-slate-50/80 transition cursor-pointer group flex items-start gap-3.5"
                    @click="router.push('/admin/companies')"
                  >
                    <!-- Logo / Avatar Doanh nghiệp -->
                    <div class="shrink-0 mt-0.5">
                      <img
                        v-if="comp.logoUrl"
                        :src="comp.logoUrl"
                        :alt="comp.name"
                        class="h-9 w-9 rounded-xl object-contain border border-slate-100 bg-white p-0.5 shadow-xs"
                      />
                      <div
                        v-else
                        class="h-9 w-9 rounded-xl flex items-center justify-center text-white text-xs font-black shadow-xs"
                        :style="{ backgroundColor: getAvatarColor(comp.name || comp.id) }"
                      >
                        {{ (comp.name || 'C').charAt(0).toUpperCase() }}
                      </div>
                    </div>

                    <!-- Khối thông tin chi tiết -->
                    <div class="min-w-0 flex-1">
                      <!-- Dòng 1: Tên doanh nghiệp & Lĩnh vực -->
                      <div class="flex items-center justify-between gap-2">
                        <p class="font-bold text-slate-900 text-sm leading-tight group-hover:text-indigo-600 transition-colors truncate" :title="comp.name">
                          {{ comp.name }}
                        </p>
                        <span
                          class="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200/60"
                          :title="comp.designation"
                        >
                          {{ comp.designation }}
                        </span>
                      </div>

                      <!-- Dòng 2: Email liên hệ & Địa chỉ -->
                      <div class="flex items-center justify-between text-xs text-slate-500 mt-1 gap-2">
                        <span class="flex items-center gap-1.5 font-mono text-slate-600 truncate min-w-0" :title="comp.email">
                          <Mail class="h-3 w-3 text-slate-400 shrink-0" />
                          <span class="truncate">{{ comp.email }}</span>
                        </span>
                        <span class="flex items-center gap-1 text-[11px] text-slate-400 shrink-0 font-medium" :title="comp.location">
                          <MapPin class="h-3 w-3 text-slate-400 shrink-0" />
                          <span>{{ comp.location }}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <!-- /COMPANY DETAILS -->

            </div>
            <!-- /ROW 3 -->

          </div>
          <!-- /MAIN LEFT AREA -->

          <!-- ═══════════ RIGHT SIDEBAR: DATE + TIMELINE ═══════════ -->
          <aside class="w-[290px] min-w-[290px] bg-white border-l border-slate-100 flex flex-col overflow-y-auto hidden xl:flex">

            <!-- Date header -->
            <div class="px-5 pt-5 pb-3 border-b border-slate-100">
              <div class="flex items-center justify-between">
                <div>
                  <div class="flex items-center gap-1.5 text-xs text-slate-500 font-bold uppercase tracking-wider">
                    <Calendar class="h-3.5 w-3.5 text-indigo-500" />
                    <span>{{ isSelectedDateToday ? 'Hôm nay' : 'Ngày đã chọn' }}</span>
                  </div>
                  <h3 class="text-lg font-black text-slate-900 mt-0.5">{{ selectedDate }}</h3>
                </div>
                <div class="inline-flex items-center gap-1 bg-slate-50 border border-slate-200/80 px-2.5 py-1 rounded-xl text-xs font-bold text-slate-700 shadow-sm">
                  <span>Tuần {{ selectedWeekNumber }}</span>
                </div>
              </div>

              <!-- Week strip -->
              <div class="flex items-center justify-between mt-4">
                <div
                  v-for="w in weekDays"
                  :key="w.dateKey"
                  class="flex flex-col items-center gap-1.5 cursor-pointer group"
                  @click="selectedInterviewDate = w.dateKey"
                >
                  <span
                    class="text-[10px] font-bold uppercase transition-colors"
                    :class="selectedInterviewDate === w.dateKey ? 'text-indigo-600 font-bold' : 'text-slate-400 group-hover:text-slate-600'"
                  >{{ w.day }}</span>
                  <span
                    class="h-8 w-8 rounded-xl flex items-center justify-center text-sm font-black transition-all"
                    :class="selectedInterviewDate === w.dateKey
                      ? 'bg-[#192a56] text-white shadow-md scale-105'
                      : 'text-slate-600 hover:bg-slate-100'"
                  >{{ w.num }}</span>
                </div>
              </div>
            </div>

            <!-- Timeline -->
            <div class="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
              <div v-if="scheduleLoading" class="py-8 text-center text-xs text-slate-400">
                <RefreshCw class="mx-auto mb-2 h-5 w-5 animate-spin text-indigo-500" />
                Đang tải lịch phỏng vấn...
              </div>
              <div v-else-if="scheduleError" class="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
                <p>{{ scheduleError }}</p>
                <button
                  type="button"
                  class="mt-2 font-semibold underline"
                  @click="fetchInterviewSchedule()"
                >
                  Thử tải lại
                </button>
              </div>
              <div
                v-else
                v-for="item in scheduleTimeline"
                :key="item.id"
                class="relative pl-5"
              >
                <!-- Time label -->
                <span class="text-xs font-mono font-bold text-slate-400 uppercase tracking-wider">{{ item.timeSlot }}</span>

                <!-- Timeline line + dot -->
                <div class="absolute left-1.5 top-5 bottom-0 w-px bg-slate-100" />
                <div class="absolute left-0 top-5 h-3 w-3 rounded-full bg-white border-2 border-[#192a56] shadow-sm" />

                <!-- Card -->
                <div
                  class="mt-1 mb-4 rounded-xl border p-3.5 transition-all hover:shadow-sm"
                  :class="item.colorClass"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <p class="text-sm font-bold text-slate-900 leading-tight truncate">{{ item.type }}</p>
                      <p class="text-xs text-slate-600 mt-0.5 leading-tight truncate">{{ item.position }}</p>
                    </div>
                    <span class="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {{ item.statusLabel }}
                    </span>
                  </div>
                  <!-- Footer -->
                  <div class="mt-3 border-t border-current/10 pt-2.5">
                    <span class="text-xs text-slate-500 font-medium">{{ item.timeRange }}</span>
                    <div class="mt-2 flex items-center gap-2">
                      <img
                        v-if="item.candidateAvatar"
                        :src="item.candidateAvatar"
                        :alt="item.candidateName"
                        class="h-6 w-6 rounded-full object-cover border-2 border-white shadow-sm"
                      />
                      <span
                        v-else
                        class="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white text-[10px] font-bold text-white"
                        :style="{ backgroundColor: getAvatarColor(item.candidateName) }"
                      >
                        {{ item.candidateName.slice(0, 1).toUpperCase() }}
                      </span>
                      <div class="min-w-0 text-[11px] leading-tight">
                        <p class="truncate font-semibold text-slate-700">{{ item.candidateName }}</p>
                        <p class="truncate text-slate-500">{{ item.interviewerName }}</p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Empty slots hint -->
              <div
                v-if="!scheduleLoading && !scheduleError && scheduleTimeline.length === 0"
                class="pl-5 text-xs text-slate-400 italic pb-2"
              >
                Không có lịch phỏng vấn trong ngày này.
              </div>
            </div>

            <!-- See all button -->
            <div class="px-4 pb-4 pt-2 border-t border-slate-100">
              <button
                type="button"
                class="w-full py-3 rounded-xl bg-[#192a56] hover:bg-[#1e3465] text-white text-sm font-bold transition shadow-md hover:shadow-lg"
                @click="router.push('/admin/interviews')"
              >
                Xem Toàn Bộ Lịch Phỏng Vấn
              </button>
            </div>

          </aside>
          <!-- /RIGHT SIDEBAR -->

      </div>
      <!-- /BODY -->

    </div>
    <!-- /wrapper -->

  </div>
</template>

<style scoped>
::-webkit-scrollbar { width: 4px; height: 4px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 9999px; }
::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
body { -webkit-font-smoothing: antialiased; }

/* ── Hiệu ứng 4 viên màu xoay quỹ đạo & bung nở tự nhiên (Orbit & Expand) ── */
@keyframes donutOrbitAnim {
  0% {
    transform: rotate(-90deg);
  }
  100% {
    transform: rotate(270deg);
  }
}

.animate-donut-orbit {
  animation: donutOrbitAnim 1.1s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

.donut-segment {
  transition: stroke-dasharray 0.75s cubic-bezier(0.16, 1, 0.3, 1),
              stroke-dashoffset 0.75s cubic-bezier(0.16, 1, 0.3, 1),
              stroke-linecap 0.2s ease;
}
</style>
