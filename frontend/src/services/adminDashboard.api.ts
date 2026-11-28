/**
 * Admin Dashboard API Service
 *
 * Tập trung các API phục vụ cho Admin Dashboard V2.
 * Kết nối các endpoint chuẩn của hệ thống:
 * - adminDashboardApi.getHeaderKpi()         -> GET /admin/dashboard/header-stats
 * - adminDashboardApi.getCandidateFlow()      -> GET /admin/applications/flow-stats
 */
import { http } from './http';

export interface DashboardHeaderStats {
  totalUsers: number;
  activeUsers: number;
  candidateUsers: number;
  employerUsers: number;
  totalUsersGrowth: number;

  totalCompanies: number;
  companiesGrowth: number;

  openJobs: number;
  urgentJobs: number;
  jobsGrowth: number;

  pendingActions: number;
  pendingJobs: number;
  aiFlaggedJobs: number;
  actionsGrowth: number;
}

export interface CandidateFlowStats {
  applications: number;
  interview: number;
  screening: number;
  onboarding: {
    withdrewPct: number;
    onHoldPct: number;
    hiredPct: number;
    declinedPct: number;
  };
  rawCounts: {
    pending: number;
    viewed: number;
    screening: number;
    interview: number;
    offered: number;
    hired: number;
    rejected: number;
    withdrawn: number;
    total: number;
  };
  period: { from: string; to: string };
}

export interface MonthlyHiringBar {
  month: string;
  monthNumber: number;
  val: number;
  hires: number;
  total: number;
  active?: boolean;
  isFuture?: boolean;
}

export interface MonthlyHiringStats {
  year: number;
  summary: {
    totalApplications: number;
    totalHires: number;
    averageHiringRate: number;
    peakMonth: string;
  };
  months: MonthlyHiringBar[];
}

export interface DashboardCandidateItem {
  id: string;
  name: string;
  role: string;
  companyName: string;
  aiMatchScore?: number | null;
  status: 'Hired' | 'Rejected' | 'Screening' | 'Pending' | 'Interview' | 'Offered' | 'Withdrawn';
  rawStatus: string;
  date: string;
  appliedAt: string;
  avatarUrl?: string | null;
}

export const adminDashboardApi = {
  /**
   * Lấy dữ liệu 4 Card KPI Header với số liệu thật & % tăng trưởng tính từ DB
   */
  async getHeaderKpi(): Promise<DashboardHeaderStats> {
    const res = await http.get<{ success: boolean; data: DashboardHeaderStats }>('/admin/dashboard/header-stats');
    if (!res.data?.success || !res.data?.data) {
      throw new Error('Backend không trả về số liệu dashboard hợp lệ.');
    }
    return res.data.data;
  },

  /**
   * Lấy số liệu Quy trình ứng tuyển (Candidate Flow Funnel)
   */
  async getCandidateFlow(from?: string, to?: string): Promise<CandidateFlowStats> {
    const params: Record<string, string> = {};
    if (from) params.from = from;
    if (to) params.to = to;

    const res = await http.get<{ success: boolean; data: CandidateFlowStats }>('/admin/applications/flow-stats', {
      params,
    });
    return res.data.data;
  },

  /**
   * Lấy số liệu Biểu đồ tỷ lệ tuyển dụng qua 12 tháng (Monthly Hiring Rate)
   */
  async getMonthlyHiring(year?: number): Promise<MonthlyHiringStats> {
    const params: Record<string, string | number> = {};
    if (year) params.year = year;

    const res = await http.get<{ success: boolean; data: MonthlyHiringStats }>('/admin/dashboard/monthly-hiring', {
      params,
    });
    return res.data.data;
  },

  /**
   * Lấy danh sách ứng viên theo chu kỳ thời gian (Candidate List) từ DB
   */
  async getCandidateList(period?: string, limit = 10): Promise<DashboardCandidateItem[]> {
    const params: Record<string, string | number> = { limit };
    if (period) params.period = period;

    const res = await http.get<{ success: boolean; data: DashboardCandidateItem[] }>('/admin/dashboard/candidate-list', {
      params,
    });
    return res.data.data;
  },
};
