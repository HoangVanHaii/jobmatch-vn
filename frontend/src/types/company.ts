/**
 * Company types — đồng bộ với backend (companies schema + controller response).
 * Frontend dùng các type này làm contract khi gọi companyApi.
 */

/** Lifecycle status của công ty (enum company_status ở DB) */
export type CompanyStatus = 'active' | 'banned' | 'removed';

/** Social links, vd: { linkedin, facebook, website, ... } */
export type CompanySocial = Record<string, string>;

/** Địa chỉ linh hoạt, vd: { city, district, address, lat, lng, ... } */
export type CompanyAddress = Record<string, unknown>;

/** Metadata mở rộng, mặc định {} ở DB */
export type CompanyMetadata = Record<string, unknown>;

/** Job rút gọn gắn kèm trang profile công ty (backend withLiveJobs) */
export interface CompanyJob {
  id: string;
  title: string;
  slug: string | null;
  jobLevel?: string | null;
  jobType?: string | null;
  salaryMin?: string | null; // numeric(15,0) -> JSON trả về dạng string
  salaryMax?: string | null;
  location?: Record<string, unknown> | null;
  publishedAt?: string | null; // ISO 8601 timestamp
}

/** Một dòng trong bảng companies */
export interface Company {
  id: string;
  name: string;
  slug: string;
  logoUrl?: string | null;
  description?: string | null;
  industry?: string | null;
  sizeRange?: string | null;
  website?: string | null;
  status: CompanyStatus;
  social?: CompanySocial | null;
  address?: CompanyAddress | null;
  createdBy?: string | null;
  email?: string | null;
  jobCount?: number;
  liveJobCount?: number;
  createdAt: string; // ISO 8601
  metadata?: CompanyMetadata;
  /** Chỉ xuất hiện khi lấy chi tiết (getById/getBySlug) qua withLiveJobs */
  jobs?: CompanyJob[];
}

/** Global counts and filter options for the admin company directory. */
export interface CompanyAdminSummary {
  total: number;
  byStatus: Record<CompanyStatus, number>;
  industries: string[];
  sizeRanges: string[];
}

/** Payload tạo công ty — POST /companies (slug tự sinh, createdBy lấy từ token) */
export interface CreateCompanyPayload {
  name: string;
  logoUrl?: string;
  description?: string;
  industry?: string;
  sizeRange?: string;
  website?: string;
  social?: CompanySocial;
  address?: CompanyAddress;
  metadata?: CompanyMetadata;
}

/** Payload cập nhật — PATCH /companies/:id (toàn bộ field optional) */
export type UpdateCompanyPayload = Partial<CreateCompanyPayload>;

/** Query params cho GET /companies */
export interface ListCompaniesQuery {
  search?: string;
  industry?: string;
  sizeRange?: string;
  status?: CompanyStatus;
  page?: number;
  limit?: number;
}

/** Kết quả phân trang từ GET /companies */
export interface CompanyListResult {
  items: Company[];
  total: number;
  page: number;
  limit: number;
}

/**
 * Response của GET /companies/me — company của user hiện tại (qua membership).
 * Trả `null` khi user chưa thuộc company nào (không phải 404).
 * Slim shape — chỉ field cần cho UI header/picker.
 */
export interface MyCompany {
  id: string;
  name: string;
  logoUrl: string | null;
  role?: 'owner' | 'member';
}

/**
 * Thông tin người gửi lời mời — subset của User, đủ để hiển thị
 * "Mời bởi <tên>" trên UI. `email`/`fullName`/`avatarUrl` nullable vì
 * Drizzle LEFT JOIN infer type là `string | null` (mặc dù `users.email`
 * thực tế NOT NULL trong DB, user_profiles.fullName/avatarUrl thì nullable).
 */
export interface InviterInfo {
  userId: string;
  fullName: string | null;
  email: string | null;
  avatarUrl: string | null;
}

/**
 * Một lời mời đang chờ user chấp nhận. Response của GET /companies/me/invites.
 *
 * Slim shape — chỉ field cần để render invite card trên CompanyView empty
 * state. BE chỉ trả invite của chính user đang request (lấy userId từ token).
 */
export interface CompanyInvite {
  companyId: string;
  companyName: string;
  companySlug: string;
  companyLogoUrl: string | null;
  companyIndustry: string | null;
  companySizeRange: string | null;
  /** Role mà user được mời vào. */
  role: 'owner' | 'member';
  /** Thời điểm được mời (= invitedAt vì member row được insert tại thời điểm invite). */
  invitedAt: string;
  /** Người gửi lời mời — null nếu row cũ trước migration 0025 hoặc owner tự tạo. */
  invitedBy: InviterInfo | null;
}
