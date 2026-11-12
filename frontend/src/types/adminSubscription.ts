/**
 * Types dành riêng cho giao diện Admin Subscription (SubscriptionsView & subcomponents).
 * Tách biệt với backend DTOs trong src/types/billing.ts.
 */

/** Chế độ xem ở dashboard Subscription admin: Toàn hệ thống ('all') | Theo Gói ('plan') | Theo User ('user') */
export type ViewMode = 'all' | 'plan' | 'user';

/** Dữ liệu rút gọn của User cho picker và drilldown trong dashboard */
export interface PickerUser {
  id: string;
  fullName: string | null;
  avatarUrl: string | null;
  role: 'candidate' | 'employer' | 'admin';
  email?: string | null;
}

/** Phần tử phân bổ doanh thu theo gói (cho KPI 1 & breakdown chart) */
export interface PlanSlice {
  planId: string;
  code: string;
  name: string;
  displayName: string;
  count: number;
  value: number;
  pct: number;
  color: string;
}

