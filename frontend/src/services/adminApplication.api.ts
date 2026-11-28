import { http } from './http';
import type {
  AdminApplicationCounts,
  AdminApplicationListRow,
  ApplicationDetail,
  ApplicationStatus,
  PaginationMeta,
  UpdatedStatus,
} from '@/types/application';

export interface AdminApplicationListParams {
  q?: string;
  status?: ApplicationStatus;
  page?: number;
  limit?: number;
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
}

export const adminApplicationApi = {
  list: async (params: AdminApplicationListParams = {}) => {
    const clean: Record<string, string | number> = {};
    if (params.q) clean.q = params.q;
    if (params.status) clean.status = params.status;
    if (params.page) clean.page = params.page;
    if (params.limit) clean.limit = params.limit;

    const response = await http.get<{
      success: boolean;
      data: AdminApplicationListRow[];
      pagination: PaginationMeta;
    }>('/admin/applications', { params: clean });

    return { data: response.data.data, pagination: response.data.pagination };
  },

  counts: async (): Promise<AdminApplicationCounts> => {
    const response = await http.get<ApiResponse<AdminApplicationCounts>>('/admin/applications/counts');
    return response.data.data;
  },

  detail: async (applicationId: string): Promise<ApplicationDetail> => {
    const response = await http.get<ApiResponse<ApplicationDetail>>(`/admin/applications/${applicationId}`);
    return response.data.data;
  },

  updateStatus: async (
    applicationId: string,
    status: ApplicationStatus,
  ): Promise<UpdatedStatus> => {
    const response = await http.patch<ApiResponse<UpdatedStatus>>(
      `/admin/applications/${applicationId}/status`,
      { status },
    );
    return response.data.data;
  },
};
