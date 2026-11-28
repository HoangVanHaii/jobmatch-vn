/**
 * Admin Dashboard Store — Pinia store quản lý state cho Admin Dashboard
 */
import { defineStore } from 'pinia';
import { ref } from 'vue';
import {
  adminDashboardApi,
  type DashboardHeaderStats,
  type CandidateFlowStats,
  type MonthlyHiringStats,
  type DashboardCandidateItem,
} from '@/services/adminDashboard.api';
import { useToastStore } from './toast';

export const useAdminDashboardStore = defineStore('adminDashboard', () => {
  const toast = useToastStore();

  const loading = ref(false);
  const flowLoading = ref(false);
  const monthlyLoading = ref(false);
  const error = ref<string | null>(null);
  const headerStatsLoaded = ref(false);

  const headerStats = ref<DashboardHeaderStats>({
    totalUsers: 0,
    activeUsers: 0,
    candidateUsers: 0,
    employerUsers: 0,
    totalUsersGrowth: 0,

    totalCompanies: 0,
    companiesGrowth: 0,

    openJobs: 0,
    urgentJobs: 0,
    jobsGrowth: 0,

    pendingActions: 0,
    pendingJobs: 0,
    aiFlaggedJobs: 0,
    actionsGrowth: 0,
  });

  const candidateFlow = ref<CandidateFlowStats | null>(null);
  const monthlyHiring = ref<MonthlyHiringStats | null>(null);
  const candidateList = ref<DashboardCandidateItem[]>([]);
  const candidatesLoading = ref(false);

  /**
   * Fetch toàn bộ KPI cho 4 cards Header
   */
  async function fetchHeaderKpi(silent = false): Promise<void> {
    if (!silent) loading.value = true;
    error.value = null;

    try {
      const stats = await adminDashboardApi.getHeaderKpi();
      headerStats.value = stats;
      headerStatsLoaded.value = true;
    } catch (err: any) {
      console.error('[AdminDashboardStore] fetchHeaderKpi failed:', err);
      error.value = err?.message || 'Không thể tải số liệu thống kê';
      if (!silent) {
        toast.error('Lỗi nạp số liệu dashboard: ' + error.value);
      }
    } finally {
      if (!silent) loading.value = false;
    }
  }

  /**
   * Fetch số liệu phễu quy trình ứng tuyển
   */
  async function fetchCandidateFlow(from?: string, to?: string, silent = false): Promise<void> {
    if (!silent) flowLoading.value = true;

    try {
      const data = await adminDashboardApi.getCandidateFlow(from, to);
      candidateFlow.value = data;
    } catch (err: any) {
      console.error('[AdminDashboardStore] fetchCandidateFlow failed:', err);
      if (!silent) {
        toast.error('Lỗi nạp quy trình ứng tuyển: ' + (err?.message || 'Không có dữ liệu'));
      }
    } finally {
      if (!silent) flowLoading.value = false;
    }
  }

  /**
   * Fetch số liệu biểu đồ tỷ lệ tuyển dụng theo tháng (Monthly Hiring Rate)
   */
  async function fetchMonthlyHiring(year?: number, silent = false): Promise<void> {
    if (!silent) monthlyLoading.value = true;

    try {
      const data = await adminDashboardApi.getMonthlyHiring(year);
      monthlyHiring.value = data;
    } catch (err: any) {
      console.error('[AdminDashboardStore] fetchMonthlyHiring failed:', err);
      if (!silent) {
        toast.error('Lỗi nạp tỷ lệ tuyển dụng theo tháng: ' + (err?.message || 'Không có dữ liệu'));
      }
    } finally {
      if (!silent) monthlyLoading.value = false;
    }
  }

  /**
   * Fetch danh sách ứng viên theo chu kỳ thời gian (Candidate List)
   */
  async function fetchCandidateList(period?: string, limit = 10, silent = false): Promise<void> {
    if (!silent) candidatesLoading.value = true;

    try {
      const data = await adminDashboardApi.getCandidateList(period, limit);
      candidateList.value = data || [];
    } catch (err: any) {
      console.error('[AdminDashboardStore] fetchCandidateList failed:', err);
      if (!silent) {
        toast.error('Lỗi nạp danh sách ứng viên: ' + (err?.message || 'Không có dữ liệu'));
      }
    } finally {
      if (!silent) candidatesLoading.value = false;
    }
  }

  return {
    loading,
    flowLoading,
    monthlyLoading,
    candidatesLoading,
    error,
    headerStatsLoaded,
    headerStats,
    candidateFlow,
    monthlyHiring,
    candidateList,
    fetchHeaderKpi,
    fetchCandidateFlow,
    fetchMonthlyHiring,
    fetchCandidateList,
  };
});
