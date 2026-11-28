/**
 * Single source of truth cho các trường quota của gói (plans.features JSONB) —
 * dùng chung Admin (PlansView) và 2 trang BillingHistory để label + ngữ nghĩa
 * luôn thống nhất. Trang candidate (PricingComponent) tự giữ map riêng của bạn
 * — giá trị phải khớp với file này.
 *
 * Ngữ nghĩa chuẩn (khớp BE plan.service.getMyPlanUsage — key thiếu = không
 * được tính/quảng cáo):
 *   - key thiếu trong features hoặc = 0  → "Không hỗ trợ" (tắt)
 *   - giá trị == UNLIMITED_SENTINEL (-1) → "Không giới hạn"
 *   - số cụ thể                          → giới hạn tối đa trong kỳ
 */
import type { CountableQuotaKey } from '@/types/billing';

/** Giá trị quy ước "Không giới hạn" trong plans.features (đồng bộ với BE). */
export const UNLIMITED_SENTINEL = -1;

export const isUnlimitedQuota = (v: unknown): boolean =>
  Number(v) === UNLIMITED_SENTINEL;

export interface QuotaField {
  key: CountableQuotaKey;
  label: string;
  description: string;
  isAI?: boolean;
}

/** Label tiếng Việt — đồng bộ với QUOTA_LABEL trong PricingComponent. */
export const QUOTA_FIELDS: QuotaField[] = [
  { key: 'job_post',       label: 'Lượt đăng việc làm',           description: 'Số tin tuyển dụng Nhà tuyển dụng được đăng trong kỳ' },
  { key: 'ai_cv_parsed',   label: 'Phân tích CV',                 description: 'Số lần dùng AI đọc & điền thông tin CV', isAI: true },
  { key: 'ai_cv_analysis', label: 'Chấm điểm CV bằng AI',         description: 'Số lần AI chấm điểm độ phù hợp giữa CV và tin tuyển dụng', isAI: true },
  { key: 'ai_cv_match',    label: 'AI match hồ sơ',                description: 'Số lần AI so khớp hồ sơ ứng viên với tin tuyển dụng', isAI: true },
  { key: 'job_generation', label: 'Lượt tạo mô tả việc làm (AI)', description: 'Số lần AI viết mô tả tin tuyển dụng tự động', isAI: true },
];

/** Quota phía Ứng viên — chỉ các key này được quảng cáo trên card bảng giá candidate. */
export const CANDIDATE_QUOTA_KEYS: CountableQuotaKey[] = [
  'ai_cv_match',
  'ai_cv_parsed',
  'ai_cv_analysis',
];

export const quotaLabel = (key: string): string =>
  QUOTA_FIELDS.find((f) => f.key === key)?.label ?? key;
