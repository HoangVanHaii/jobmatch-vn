/**
 * Hằng số cấu hình giao diện & trạng thái cho Subscription admin.
 * Đặt tại src/constants/ tương tự như src/constants/planQuotas.ts.
 */
import { Crown, Zap, Award, Sparkles } from 'lucide-vue-next';
import type { SubscriptionStatus } from '@/types/billing';

export const STATUS_META: Record<SubscriptionStatus, { label: string; cls: string; dot: string }> = {
  active: { label: 'Đang chạy', cls: 'border-emerald-200 bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  expired: { label: 'Hết hạn', cls: 'border-gray-200 bg-gray-100 text-gray-600', dot: 'bg-gray-400' },
  cancelled: { label: 'Đã huỷ', cls: 'border-red-200 bg-red-50 text-red-600', dot: 'bg-red-500' },
  pending: { label: 'Chờ xử lý', cls: 'border-amber-200 bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
};

export const ROLE_META: Record<'candidate' | 'employer' | 'admin', { label: string; cls: string }> = {
  candidate: { label: 'Ứng viên', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  employer: { label: 'Nhà tuyển dụng', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  admin: { label: 'Quản trị viên', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
};

export const STATUS_TABS: { key: 'all' | SubscriptionStatus; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'active', label: 'Đang chạy' },
  { key: 'pending', label: 'Chờ xử lý' },
  { key: 'expired', label: 'Hết hạn' },
  { key: 'cancelled', label: 'Đã huỷ' },
];

export const PLAN_THEMES = [
  { icon: Crown, border: 'hover:border-blue-400', badgeBg: 'bg-blue-50 text-blue-700', iconBg: 'bg-gradient-to-br from-blue-500 to-indigo-600 text-white', accent: '#2563eb' },
  { icon: Zap, border: 'hover:border-indigo-400', badgeBg: 'bg-indigo-50 text-indigo-700', iconBg: 'bg-gradient-to-br from-indigo-500 to-violet-600 text-white', accent: '#4f46e5' },
  { icon: Award, border: 'hover:border-amber-400', badgeBg: 'bg-amber-50 text-amber-700', iconBg: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white', accent: '#f59e0b' },
  { icon: Sparkles, border: 'hover:border-emerald-400', badgeBg: 'bg-emerald-50 text-emerald-700', iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white', accent: '#10b981' },
];

export function getPlanTheme(code: string, idx: number) {
  const upper = code.toUpperCase();
  if (upper.includes('YEAR') || upper.includes('PROMAX') || upper.includes('VIP')) {
    return PLAN_THEMES[2];
  }
  if (upper.includes('PREMIUM')) {
    return PLAN_THEMES[0];
  }
  if (upper.includes('PROFESSIONAL') || upper.includes('PRO')) {
    return PLAN_THEMES[1];
  }
  if (upper.includes('FREE')) {
    return PLAN_THEMES[3];
  }
  return PLAN_THEMES[idx % PLAN_THEMES.length];
}

