/**
 * Format utilities dùng chung cho admin pages.
 *
 * Không có sẵn trong project (các file .vue hiện tại tự format inline).
 * Gom lại để 3 admin pages dùng chung — tránh lặp code.
 */

export type UserRole = 'candidate' | 'employer' | 'admin';
export type UserStatus = 'active' | 'suspended' | 'pending' | 'banned';

/** Role → label tiếng Việt cho admin UI. */
export const roleLabel = (role: UserRole): string => {
  switch (role) {
    case 'candidate': return 'Ứng viên';
    case 'employer': return 'Nhà tuyển dụng';
    case 'admin': return 'Quản trị viên';
  }
};

/** Status → label tiếng Việt. */
export const userStatusLabel = (status: UserStatus | string): string => {
  switch (status) {
    case 'active': return 'Đang hoạt động';
    case 'suspended': return 'Tạm khoá';
    case 'pending': return 'Chờ kích hoạt';
    case 'banned': return 'Đã cấm';
    default: return status;
  }
};

/** Job status → label tiếng Việt. Dùng cho toast, modal, badge — đồng bộ toàn app. */
export const jobStatusLabel = (status: string): string => {
  switch (status) {
    case 'draft': return 'Bản nháp';
    case 'pending': return 'Chờ duyệt';
    case 'ai_scanning': return 'AI đang quét';
    case 'ai_flagged': return 'AI cảnh báo';
    case 'live': return 'Đang tuyển';
    case 'expired': return 'Hết hạn';
    case 'closed': return 'Đã đóng';
    default: return status;
  }
};

export type DateInput =
  | string
  | number
  | Date
  | { createdAt?: string | number | Date | null; updatedAt?: string | number | Date | null }
  | null
  | undefined;

/**
 * Format ngày giờ dùng chung toàn app theo chuẩn "HH:mm · DD/MM/YYYY" (vd: "06:54 · 11/10/2026").
 * Hỗ trợ string ISO, timestamp, Date, hoặc object chứa createdAt/updatedAt (vd: CV).
 * Trả về chuỗi rỗng '' (hoặc fallback tuỳ chọn) nếu date không hợp lệ hoặc rỗng.
 */
export const formatDate = (
  input: DateInput,
  fallback = '',
): string => {
  if (!input) return fallback;

  let raw: unknown = input;
  if (typeof input === 'object' && !(input instanceof Date)) {
    raw =
      (input as { updatedAt?: unknown; createdAt?: unknown }).updatedAt ||
      (input as { updatedAt?: unknown; createdAt?: unknown }).createdAt;
    if (!raw) return fallback;
  }

  const d = raw instanceof Date ? raw : new Date(raw as string | number);
  if (Number.isNaN(d.getTime())) return fallback;

  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();

  return `${hours}:${minutes} · ${day}/${month}/${year}`;
};

/** Alias formatDateTime → formatDate để đồng bộ toàn app */
export const formatDateTime = formatDate;

/**
 * Relative time tiếng Việt — "vừa xong", "5 phút trước", "3 giờ trước",
 * "2 ngày trước", "1 tháng trước". Dùng cho last activity.
 */
export const relativeTime = (iso: string | Date | null | undefined): string => {
  if (!iso) return '—';
  const d = iso instanceof Date ? iso : new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const diff = Date.now() - d.getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 30) return 'vừa xong';
  if (sec < 60) return `${sec} giây trước`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} phút trước`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} giờ trước`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} ngày trước`;
  const month = Math.floor(day / 30);
  if (month < 12) return `${month} tháng trước`;
  const year = Math.floor(month / 12);
  return `${year} năm trước`;
};

/** Initials cho avatar fallback — lấy 1-2 chữ cái đầu của tên. */
export const initialsFromName = (name: string | null | undefined, email?: string): string => {
  const src = (name ?? '').trim() || (email ?? '').split('@')[0];
  if (!src) return '?';
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
};

/**
 * Bỏ dấu tiếng Việt (và các dấu combining khác) — cho search tolerant.
 * "Nguyễn Văn A" → "Nguyen Van A", cho phép user gõ "nguyen" match "Nguyễn".
 *
 * Cách: tách ký tự gốc + combining mark (NFD), rồi strip mark.
 * Đơn giản, không cần thư viện như `unidecode` — chỉ xử lý diacritics Latin cơ bản
 * (đủ cho tên + email tiếng Việt). Ký tự ngoài Latin (Hán Nôm, v.v.) sẽ giữ nguyên.
 */
export const removeDiacritics = (str: string): string =>
  str.normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * "Hôm nay" / "Hôm qua" / formatted date — dùng cho metric "Mới trong X ngày".
 * Trả true nếu date rơi vào last N ngày.
 */
export const isWithinDays = (iso: string | Date | null | undefined, days: number): boolean => {
  if (!iso) return false;
  const d = iso instanceof Date ? iso : new Date(iso);
  if (isNaN(d.getTime())) return false;
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  return d.getTime() >= cutoff;
};

/** Format ngày ngắn chuẩn DD/MM/YYYY (ví dụ: "14/10/2026") */
export const formatDateShort = (iso: string | Date | null | undefined): string => {
  if (!iso) return '—';
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

/** Format số tiền đầy đủ kèm ký hiệu ₫ (ví dụ: "100.000₫") */
export const formatFullVnd = (n: number | string | undefined | null): string =>
  `${Number(n || 0).toLocaleString('vi-VN')}₫`;

/** Format doanh thu rút gọn thông minh: 0₫, 500.000₫, 10tr, 1,5 tỷ */
export const formatRevenue = (vnd: string | number | undefined): string => {
  if (vnd === undefined) return '—';
  const n = Number(vnd);
  if (n === 0) return '0₫';
  if (n >= 1_000_000_000) {
    const ty = n / 1_000_000_000;
    const text =
      ty >= 10
        ? Math.round(ty).toLocaleString('vi-VN')
        : ty.toFixed(1).replace('.', ',').replace(',0', '');
    return `${text} tỷ`;
  }
  if (n < 1_000_000) return `${n.toLocaleString('vi-VN')}₫`;
  if (n < 10_000_000) {
    const text = (n / 1_000_000).toFixed(1).replace('.', ',').replace(',0', '');
    return `${text}tr`;
  }
  return `${Math.round(n / 1_000_000).toLocaleString('vi-VN')}tr`;
};

/** Hiển thị 'Miễn phí' nếu giá 0 hoặc chuỗi VND */
export const priceOrFree = (vnd: string | number): string =>
  Number(vnd) === 0 ? 'Miễn phí' : formatFullVnd(Number(vnd));

/** Chuyển số ngày thành chuỗi chu kỳ tiếng Việt */
export const cycleText = (days: number): string =>
  days === 30 ? 'Tháng (30 ngày)' : days === 365 ? 'Năm (365 ngày)' : `${days} ngày`;

/** Chuẩn hoá tên gói kèm chu kỳ hiển thị (Tháng / Năm) */
export const formatPlanLabel = (name: string, code: string, durationDays: number): string => {
  const baseName = name.replace(/\s*plan\s*$/i, '').trim() || name;
  const upper = code.toUpperCase();
  if (upper.includes('YEAR') || durationDays >= 360) return `${baseName} (Năm)`;
  if (durationDays === 30) return `${baseName} (Tháng)`;
  return baseName;
};

/** Tính số ngày còn lại của gói đang chạy (trả về null nếu không active) */
export function daysLeft(row: { status: string; expiresAt: string }): number | null {
  if (row.status !== 'active') return null;
  const ms = new Date(row.expiresAt).getTime() - Date.now();
  if (ms <= 0) return null;
  return Math.ceil(ms / 86_400_000);
}

const AVATAR_COLORS = ['#4f46e5', '#0ea5e9', '#f97316', '#10b981', '#ec4899'];
/** Sinh màu ngẫu nhiên nhưng ổn định cho avatar theo seed (id/email) */
export const avatarColor = (seed: string): string => {
  const sum = [...seed].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
};

/** Tạo danh sách số trang có dấu ba chấm (…) cho phân trang */
export function buildPageNumbers(total: number, cur: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const result: (number | 'ellipsis')[] = [1];
  const start = Math.max(2, cur - 1);
  const end = Math.min(total - 1, cur + 1);
  if (start > 2) result.push('ellipsis');
  for (let i = start; i <= end; i++) result.push(i);
  if (end < total - 1) result.push('ellipsis');
  result.push(total);
  return result;
}

