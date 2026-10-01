/**
 * Admin Companies Store — Pinia state cho trang /admin/companies.
 */
import { defineStore } from 'pinia';
import { ref, computed, watch } from 'vue';
import { adminCompanyApi } from '@/services/adminCompany.api';
import type { Company, CompanyStatus } from '@/types/company';
import { useToastStore } from './toast';

export interface AdminCompaniesFilters {
  search: string;
  status: CompanyStatus | 'all';
  industry: string;
  sizeRange: string;
}

const DEFAULT_FILTERS: AdminCompaniesFilters = {
  search: '',
  status: 'all',
  industry: '',
  sizeRange: '',
};

export const useAdminCompaniesStore = defineStore('adminCompanies', () => {
  const companies = ref<Company[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const page = ref(1);
  const pageSize = ref(20);
  const total = ref(0);
  const filters = ref<AdminCompaniesFilters>({ ...DEFAULT_FILTERS });

  const paged = computed(() => companies.value);
  const canGoNext = computed(() => page.value * pageSize.value < total.value);
  const canGoPrev = computed(() => page.value > 1);

  const summary = computed(() => ({
    total: total.value,
    displayed: companies.value.length,
  }));

  async function refetch(): Promise<void> {
    loading.value = true;
    error.value = null;
    try {
      const res = await adminCompanyApi.list({
        page: page.value,
        limit: pageSize.value,
        search: filters.value.search || undefined,
        status: filters.value.status !== 'all' ? filters.value.status : undefined,
        industry: filters.value.industry || undefined,
        sizeRange: filters.value.sizeRange || undefined,
      });
      companies.value = res.data;
      total.value = res.pagination.total;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không tải được danh sách công ty';
      error.value = msg;
      companies.value = [];
      total.value = 0;
    } finally {
      loading.value = false;
    }
  }

  watch(page, () => {
    refetch();
  });

  function setFilter<K extends keyof AdminCompaniesFilters>(
    key: K,
    value: AdminCompaniesFilters[K],
  ): void {
    const before = filters.value[key];
    filters.value[key] = value;
    if (before !== value) {
      page.value = 1;
      refetch();
    }
  }

  function resetFilters(): void {
    filters.value = { ...DEFAULT_FILTERS };
    page.value = 1;
    refetch();
  }

  async function changeStatus(companyId: string, status: CompanyStatus): Promise<void> {
    const toast = useToastStore();
    try {
      await adminCompanyApi.updateStatus(companyId, status);
      const c = companies.value.find((x: Company) => x.id === companyId);
      if (c) c.status = status;
      toast.success('Đã cập nhật trạng thái công ty');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Cập nhật thất bại';
      toast.error(msg);
    }
  }

  function goToPage(p: number): void {
    if (p >= 1) page.value = p;
  }
  function nextPage(): void {
    if (canGoNext.value) page.value += 1;
  }
  function prevPage(): void {
    if (canGoPrev.value) page.value -= 1;
  }

  return {
    companies, loading, error, page, pageSize, total, filters,
    paged, canGoNext, canGoPrev, summary,
    refetch, setFilter, resetFilters, changeStatus,
    goToPage, nextPage, prevPage,
  };
});
