/**
 * Auth Pinia store
 */
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { authApi } from '@services/auth.api';
// Import bằng dynamic require-style để tránh circular dependency:
// notification.ts → socket.ts (không phụ thuộc auth), an toàn.
import { useNotificationStore } from './notification';
import { useCompanyMemberStore } from './companyMember';
import { disconnectSocket } from '@services/socket';

/** OAuth provider enum — đồng bộ với backend `oauthProviderEnum`. */
export type OAuthProviderType = 'google' | 'facebook' | 'github';

/** 1 OAuth account user đã link — dùng cho Settings UI hiển thị "Đã kết nối Google". */
export interface LinkedProvider {
  provider: OAuthProviderType;
  /** Email user dùng với provider này (vd "ten@gmail.com") — optional vì có thể null. */
  providerEmail?: string | null;
}

export interface User {
  id: string;
  email: string;
  role: 'candidate' | 'employer' | 'admin';
  status: string;
  /** Từ user_profiles (qua GET /users/me JOIN). Có thể null nếu user chưa cập nhật profile. */
  fullName?: string | null;
  /** Avatar từ user_profiles (Google/Facebook/GitHub OAuth, hoặc user upload). */
  avatarUrl?: string | null;
  metadata?: Record<string, unknown>;
  /**
   * User có local password (signup bằng form email+password).
   * `false` nếu user đăng ký qua OAuth-only (Google/Facebook/GitHub) và chưa set
   * password local. Settings UI dùng để ẩn form đổi mật khẩu cho OAuth-only user.
   */
  hasPassword?: boolean;
  /**
   * OAuth providers user đã link. Mỗi user có thể link nhiều provider (vd vừa
   * password vừa Google). Settings UI liệt kê row cho từng provider đã link.
   */
  linkedProviders?: LinkedProvider[];
  /** Timestamp tạo tài khoản — dùng cho "Ngày tham gia" + metric "Mới trong 30 ngày". */
  createdAt?: Date | string | null;
  /** Timestamp cập nhật cuối — dùng cho "Hoạt động gần nhất". */
  updatedAt?: Date | string | null;
  /** Thời điểm tài khoản xác thực email. */
  emailVerifiedAt?: Date | string | null;
  /** Lần đăng nhập gần nhất, không dùng updatedAt thay thế. */
  lastLoginAt?: Date | string | null;
  phone?: string | null;
  /**
   * Timestamp xoá mềm. BE lưu field riêng `deleted_at` (không phải status enum).
   * Nếu != null thì user đã bị soft delete — status vẫn giữ giá trị cũ.
   * FE filter loại user đã xoá khỏi admin list.
   */
  deletedAt?: Date | string | null;
}

/* ============================================================================
 * Pending OTP verification — lưu email in-memory cho flow OTP
 *
 * Vấn đề cũ: VerifyOtpView đọc email từ `route.query.email` (URL) → leak vào
 *   address bar, browser history, Referer header, server access log.
 *
 * Quyết định hiện tại: chỉ lưu trong memory (Pinia ref) — KHÔNG vào sessionStorage
 *   /localStorage. Nghĩa là F5 sẽ mất email → user quay lại /register, đăng ký
 *   lại (backend sẽ gửi OTP mới).
 *
 *   Đánh đổi: thêm 1 bước cho user khi F5. Được:
 *     - Không lưu PII xuống disk/browser store ở bất kỳ dạng nào.
 *     - Không có risk bị stale state (vd sessionStorage bị chunk quota, private
 *       mode block, multi-tab conflict).
 *     - Không phải cleanup khi đăng xuất hay xóa lịch sử.
 *
 * Nếu sau muốn F5-resilient, đẩy phần "storing" xuống BE (HttpOnly cookie /
 *   Redis session theo tab id) — đó là giải pháp đúng kiểu cho OTP flow, không
 *   phải FE storage.
 * ==========================================================================*/

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null);
  const accessToken = ref<string | null>(localStorage.getItem('access_token'));
  const refreshToken = ref<string | null>(localStorage.getItem('refresh_token'));
  const isLoading = ref(false);
  /**
   * Email đang chờ verify OTP. Null = chưa register / verify xong → redirect
   * về /register hoặc /login (tùy source). Chỉ sống trong SPA memory — F5 sẽ mất.
   */
  const pendingVerifyEmail = ref<string | null>(null);
  /**
   * Đánh dấu email pending đến từ flow nào:
   * - 'register': OTP vừa được gửi ở RegisterView → KHÔNG cần resend
   * - 'login'   : User bấm "Xác thực ngay" từ LoginView → OTP có thể đã expired → CẦN resend
   *
   * VerifyOtpView đọc flag này để quyết định auto-resend + hiển thị link "← Quay lại".
   * F5-safe: source cũng được pass qua URL query (?from=login|register) để sống qua reload.
   */
  const pendingVerifySource = ref<'register' | 'login' | null>(null);
  let initPromise: Promise<void> | null = null;

  const isAuthenticated = computed(() => !!user.value && !!accessToken.value);

  const fetchMe = async (): Promise<void> => {
    try {
      const { data } = await authApi.me();
      // data.data là optional trong generic; interceptor success validation đảm
      // bảo 2xx + success=true đồng nghĩa có `data`, nhưng TS không suy ra được.
      // Fallback null nếu BE trả success=true nhưng thiếu data (contract violation).
      user.value = data.data ?? null;
      // Restore session: bind socket + notification listener để bell realtime
      // hoạt động sau khi refresh page.
      useNotificationStore().bindSocket();
    } catch { logout(); }
  };

  // Khôi phục auth state 1 lần (cho route guard). Cache promise để không gọi lại.
  const ensureInit = (): Promise<void> => {
    if (!initPromise) {
      initPromise = accessToken.value ? fetchMe() : Promise.resolve();
    }
    return initPromise;
  };

  const login = async (email: string, password: string): Promise<void> => {
    isLoading.value = true;
    try {
      const { data } = await authApi.login({ email, password });
      // Guard data.data (interceptor đảm bảo 2xx + envelope hợp lệ nhưng TS không biết).
      const payload = data.data;
      if (!payload) {
        throw new Error('Login response missing data envelope');
      }
      setTokens(payload.accessToken, payload.refreshToken);
      // BE trả `{ id, email, role }` không bao gồm `status`/`fullName`...
      // Synthesize full User shape với status='active' default (user qua login
      // chắc chắn đã active). fetchMe() sau đó sẽ populate các field optional.
      user.value = { ...payload.user, status: 'active' } as User;
      // Kết nối socket + bind notification listener (bell realtime).
      const notif = useNotificationStore();
      notif.bindSocket();
    } finally { isLoading.value = false; }
  };

  const register = async (payload: {
    email: string;
    password: string;
    fullName: string;
    role: 'candidate' | 'employer';
    agreedToTerms: true;
  }): Promise<void> => {
    isLoading.value = true;
    try {
      await authApi.registerRequestOtp(payload);
      // Không set token — user phải xác thực OTP trước (xem verifyOtp)
    } finally { isLoading.value = false; }
  };

  const verifyOtp = async (email: string, otp: string): Promise<void> => {
    isLoading.value = true;
    try {
      await authApi.registerVerifyOtp({ email, otp });
      // Xác thực xong → về trang đăng nhập (không auto-login)
    } finally { isLoading.value = false; }
  };

  const logout = async (): Promise<void> => {
    try {
      if (refreshToken.value) await authApi.logout(refreshToken.value);
    } finally {
      user.value = null;
      accessToken.value = null;
      refreshToken.value = null;
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
      // Unbind socket + reset notification list.
      const notif = useNotificationStore();
      notif.reset();
      // Xóa cache members (gồm `me` dùng phân quyền) — tránh user khác login
      // trên cùng tab đọc nhầm `me`/`owners` của tài khoản cũ.
      useCompanyMemberStore().reset();
      // Ngắt hẳn socket — BẮT BUỘC, không chỉ unbind listener.
      //
      // Socket là singleton (services/socket.ts) và `auth` callback chỉ đọc
      // access_token tại thời điểm HANDSHAKE. Nếu để connection sống qua logout,
      // nó vẫn mang danh tính user cũ và vẫn nằm trong room `user:<id cũ>` của
      // backend (notificationGateway.emitToUser). Khi user khác đăng nhập trên
      // cùng tab, bindSocket() thấy `socket.connected === true` nên KHÔNG connect
      // lại → token mới không bao giờ được gửi đi → user mới nhận notification
      // của user cũ.
      //
      // disconnect() ở đây làm `connected = false`, nên bindSocket() lần sau sẽ
      // connect lại và handshake với token mới. Các listener đăng ký qua
      // socket.on() (chat:new, notification:new, ...) bám vào instance chứ không
      // vào connection nên vẫn sống qua reconnect — không cần đăng ký lại.
      disconnectSocket();
    }
  };

  const setTokens = (access: string, refresh: string): void => {
    accessToken.value = access;
    refreshToken.value = refresh;
    localStorage.setItem('access_token', access);
    localStorage.setItem('refresh_token', refresh);
  };

  /* ============================================================================
   * Pending OTP verification helpers
   * ==========================================================================*/

  /**
   * Setter gọi SAU khi register thành công (BE đã gửi OTP), TRƯỚC khi navigate
   * sang /verify-otp. Chỉ lưu in-memory; F5/refresh sẽ reset.
   *
   * `source` cho biết email đến từ flow nào:
   * - 'register' (mặc định): OTP đã được gửi ở RegisterView → KHÔNG cần resend.
   * - 'login': User bấm "Xác thực ngay" từ LoginView → OTP có thể đã expired → CẦN resend.
   */
  const setPendingVerifyEmail = (email: string, source: 'register' | 'login' = 'register'): void => {
    pendingVerifyEmail.value = email;
    pendingVerifySource.value = source;
  };

  /** Clear sau khi verify xong, hoặc khi user quay lại /register. */
  const clearPendingVerifyEmail = (): void => {
    pendingVerifyEmail.value = null;
    pendingVerifySource.value = null;
  };

  return {
    user, accessToken, refreshToken, isLoading,
    isAuthenticated,
    pendingVerifyEmail,
    pendingVerifySource,
    fetchMe, ensureInit, login, register, verifyOtp, logout, setTokens,
    setPendingVerifyEmail, clearPendingVerifyEmail,
  };
});