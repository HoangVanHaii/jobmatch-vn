/**
 * Admin Company API — wrapper cho /api/v1/companies
 *
 * Company không có route riêng dưới /admin/ như user/job.
 * Tuy nhiên BE đã xử lý role-aware:
 *   - GET /companies?status=banned  → admin mới thấy công ty bị khóa
 *   - PATCH /companies/:id/status   → adminOnly guard
 *
 * Service này chuẩn hóa response về { data, pagination } giống adminUserApi.
 */
import { http } from './http';

import type { Company, CompanyAdminSummary, CompanyStatus } from '@/types/company';



export interface CompanyListParams {
  page?: number;
  limit?: number;
  /** Tìm theo tên công ty */
  search?: string;
  industry?: string;
  sizeRange?: string;
  /** Lọc theo status — admin có thể xem tất cả status */
  status?: CompanyStatus | 'all';
}

export interface CompanyPagination {
  page: number;
  limit: number;
  total: number;
}

export interface CompanyListResult {
  data: Company[];
  pagination: CompanyPagination;
}

export const adminCompanyApi = {
  /**
   * GET /api/v1/companies?page=&limit=&search=&status=
   * BE trả `{ success, data: { rows, total, page, limit } }`.
   */
  list: async (params: CompanyListParams = {}): Promise<CompanyListResult> => {
    const clean: Record<string, string | number> = {};
    if (params.page) clean.page = params.page;
    if (params.limit) clean.limit = params.limit;
    if (params.search) clean.search = params.search;
    if (params.industry) clean.industry = params.industry;
    if (params.sizeRange) clean.sizeRange = params.sizeRange;
    // Chỉ gửi status khi không phải 'all'
    if (params.status && params.status !== 'all') clean.status = params.status;

    const res = await http.get<unknown>('/companies', { params: clean });
    const body = res.data as { success: boolean; data: { items?: Company[]; total?: number; page?: number; limit?: number } | Company[] };

    // BE company.service.list trả { rows, total, page, limit } bên trong data
    if (body && typeof body === 'object' && 'data' in body) {
      const d = body.data;
      if (Array.isArray(d)) {
        // Bare array fallback
        return {
          data: d as Company[],
          pagination: { page: params.page ?? 1, limit: params.limit ?? d.length, total: d.length },
        };
      }
      // Object format { rows, total, page, limit }
      const wrapped = d as { items: Company[]; total: number; page: number; limit: number };
      return {
        data: wrapped.items ?? [],
        pagination: { page: wrapped.page ?? 1, limit: wrapped.limit ?? 20, total: wrapped.total ?? 0 },
      };
    }
    return { data: [], pagination: { page: 1, limit: 20, total: 0 } };
  },

  /** GET /api/v1/companies/admin-summary — status counts and filter options. */
  adminSummary: async (): Promise<CompanyAdminSummary> => {
    const res = await http.get<{ success: boolean; data: CompanyAdminSummary }>('/companies/admin-summary');
    return res.data.data;
  },

  /**
   * PATCH /api/v1/companies/:id/status (adminOnly)
   * Đổi status: active | banned | removed
   */
  updateStatus: async (companyId: string, status: CompanyStatus): Promise<void> => {
    await http.patch(`/companies/${companyId}/status`, { status });
  },
};



