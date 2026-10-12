/**
 * Plan types — mirror backend Plan interface (src/interface/plan.ts).
 *
 * priceVnd là NUMERIC ở backend → string ở FE để tránh mất precision với số lớn.
 */
export interface Plan {
  id: string;
  code: string;
  name: string;
  description?: Record<string, string> | string | null;
  priceVnd: string;
  durationDays: number;
  features: Record<string, unknown>;
  isActive: boolean | null;

  /**
   * Stats quản lý — chỉ có trên GET /plans khi admin truyền ?includeStats=true
   * (BE chặn non-admin, xem backend plan.service.list). Undefined ở các luồng
   * khác (public pricing...):
   *  - subscriberCount: số subscription đang hiệu lực của gói.
   *  - revenueVnd: tổng payments đã PAID của gói (numeric → string).
   */
  subscriberCount?: number;
  revenueVnd?: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Response shape chuẩn của backend. */
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  pagination?: Pagination;
  message?: string;
}

/** Query params cho GET /plans. */
export interface PlanListParams {
  includeInactive?: boolean;
  /** Admin only — kèm stats quản lý (subscriberCount + revenueVnd) trên từng plan. */
  includeStats?: boolean;
  page?: number;
  limit?: number;
}

/** Body cho POST /plans (admin). */
export interface PlanCreatePayload {
  code: string;
  name: string;
  description?: Record<string, string> | string | null;
  priceVnd: number;
  durationDays: number;
  features: Record<string, unknown>;
  isActive?: boolean;
}

/** Body cho PATCH /plans/:id (admin). Tất cả optional. */
export type PlanUpdatePayload = Partial<PlanCreatePayload>;
