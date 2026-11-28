import { defineStore } from 'pinia';
import { ref } from 'vue';
import { adminApplicationApi } from '@/services/adminApplication.api';
import type {
  AdminApplicationCounts,
  AdminApplicationListRow,
  ApplicationStatus,
} from '@/types/application';
import { useToastStore } from './toast';

export interface AdminApplicationFilters {
  q: string;
  status: ApplicationStatus | 'all';
}

const DEFAULT_FILTERS: AdminApplicationFilters = {
  q: '',
  status: 'all',
};

export const useAdminApplicationsStore = defineStore('adminApplications', () => {
  const rows = ref<AdminApplicationListRow[]>([]);
  const counts = ref<AdminApplicationCounts | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const page = ref(1);
  const pageSize = ref(20);
  const total = ref(0);
  const filters = ref<AdminApplicationFilters>({ ...DEFAULT_FILTERS });

  async function refetch(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      const result = await adminApplicationApi.list({
        q: filters.value.q || undefined,
        status: filters.value.status === 'all' ? undefined : filters.value.status,
        page: page.value,
        limit: pageSize.value,
      });
      rows.value = result.data;
      total.value = result.pagination.total;
    } catch (e) {
      error.value = e instanceof Error ? e.message : 'Không tải được danh sách ứng tuyển';
      rows.value = [];
      total.value = 0;
    } finally {
      loading.value = false;
    }
  }

  async function fetchCounts(): Promise<void> {
    try {
      counts.value = await adminApplicationApi.counts();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Không tải được số lượng ứng tuyển';
      useToastStore().error(message);
    }
  }

  function setSearch(q: string): void {
    if (filters.value.q === q) return;
    filters.value.q = q;
    page.value = 1;
    void refetch();
  }

  function setStatus(status: ApplicationStatus | 'all'): void {
    if (filters.value.status === status) return;
    filters.value.status = status;
    page.value = 1;
    void refetch();
  }

  function goToPage(nextPage: number): void {
    if (nextPage < 1 || nextPage === page.value) return;
    page.value = nextPage;
    void refetch();
  }

  async function updateStatus(
    applicationId: string,
    status: ApplicationStatus,
  ): Promise<boolean> {
    try {
      await adminApplicationApi.updateStatus(applicationId, status);
      useToastStore().success('Đã cập nhật trạng thái ứng tuyển');
      await Promise.all([refetch(), fetchCounts()]);
      return true;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Cập nhật trạng thái thất bại';
      useToastStore().error(message);
      return false;
    }
  }

  return {
    rows,
    counts,
    loading,
    error,
    page,
    pageSize,
    total,
    filters,
    refetch,
    fetchCounts,
    setSearch,
    setStatus,
    goToPage,
    updateStatus,
  };
});
