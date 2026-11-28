import type { InferSelectModel, InferInsertModel } from 'drizzle-orm';
import { subscriptions } from '../db/schema';

/**
 * Mirror `subscription_status` pg enum (xem db/schema/enums.ts).
 * Dùng cho API response + helper normalize `resolveSubscriptionStatus`.
 */
export type SubscriptionStatus = 'active' | 'expired' | 'cancelled' | 'pending';

/** Row thô từ bảng `subscriptions` (Drizzle InferSelectModel). */
export type Subscription = InferSelectModel<typeof subscriptions>;

/** Row insert vào bảng `subscriptions` (Drizzle InferInsertModel). */
export type NewSubscription = InferInsertModel<typeof subscriptions>;

/**
 * Subscription kèm thông tin plan (denormalized từ INNER JOIN plans).
 *
 * - Trả về Date object từ service layer (chưa serialize).
 * - Controller sẽ convert Date → ISO string trước khi response
 *   (xem `SubscriptionListItem` dưới đây).
 *
 * `totalTokens` chỉ được populate ở `subscriptionService.listByUser` (cho
 * section "Lịch sử subscription" của BillingHistoryView), không có trong
 * admin list/update response.
 */
export type SubscriptionWithPlan = Subscription & {
    planCode: string;
    planName: string;
    planDurationDays: number;
    priceVnd: string;
    totalTokens?: number;
    /** Actual amount collected from linked paid payments; differs from current plan price. */
    paidAmountVnd?: string;
    /** Latest successful payment timestamp, used for revenue reporting. */
    paidAt?: Date | null;

    /**
     * Thông tin user — chỉ populate ở admin `list` (join users/user_profiles).
     * `listByUser` không join (user tự xem của mình) → các field này undefined.
     */
    userEmail?: string;
    userFullName?: string | null;
    userAvatarUrl?: string | null;
};

/**
 * Subscription trả về qua API (Date đã convert sang ISO string).
 * Dùng cho `GET /subscriptions/me` response.
 */
export type SubscriptionListItem = Omit<
    SubscriptionWithPlan,
    'startedAt' | 'expiresAt' | 'createdAt'
> & {
    startedAt: string;
    expiresAt: string;
    createdAt: string;
};

/**
 * Payload cho admin update 1 subscription (CS tool: extend expiry, force cancel, toggle autoRenew).
 *
 * - status:    Optional SubscriptionStatus. cancelled là terminal — không thể forward từ cancelled.
 * - expiresAt: Optional ISO string. Service sẽ parse sang Date.
 * - autoRenew: Optional boolean.
 *
 * Mọi fields optional — chỉ update fields nào có mặt.
 */
export interface AdminUpdateSubscriptionPayload {
    status?: SubscriptionStatus;
    expiresAt?: string;
    autoRenew?: boolean;
}