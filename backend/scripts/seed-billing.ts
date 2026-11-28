/**
 * Seed billing — đổ dữ liệu đa dạng cho các trang Admin (Plans / Subscriptions):
 *   - 5 gói (upsert, UUID giữ nguyên từ seed-plans.ts)
 *   - 50 user (32 candidate + 18 employer) + user_profiles đầy đủ thông tin
 *   - 120 subscription đa dạng: active / expired / cancelled / pending,
 *     startedAt rải trong ~6 tháng gần nhất, autoRenew trộn
 *   - payments 'paid' tương ứng các sub đã kích hoạt → trang Plans thấy được
 *     doanh thu thật, trang Payments có dữ liệu
 *
 * Cách chạy:
 *   npm run db:seed:billing
 *   # hoặc: tsx scripts/seed-billing.ts
 *   (Chạy `npm run db:seed:plans` trước nếu DB chưa có plans — script này
 *   cũng tự upsert 5 gói với UUID cố định nên chạy độc lập vẫn được.)
 *
 * Idempotency & an toàn:
 *  - Guard đầu script: nếu đã có subscription với payos_order_id LIKE 'SEED-%'
 *    → dừng, không seed đè (muốn re-seed thì xoá các row đó trước).
 *  - User: email unique `seed.{role}.{n}@jobmatch.test` + onConflictDoNothing.
 *  - Ràng buộc 0043 uniq_one_active_sub_per_user: mỗi user TỐI ĐA 1 sub
 *    'active' — script phân bổ 40 active cho 40 user khác nhau.
 *
 * Đăng nhập thử (mọi user seed): Password123!
 *
 * RNG: LCG seed cố định (42) → chạy lại cho bộ dữ liệu GIỐNG HỆT nhau
 * (dễ debug UI), không phải random mỗi lần một kiểu.
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import dayjs from 'dayjs';
import { inArray, like, sql } from 'drizzle-orm';
import { db, pool } from '../src/config/database';
import {
  users,
  userProfiles,
  plans,
  subscriptions,
  payments,
} from '../src/db/schema';
import { logger } from '../src/config/logger';

// ============================================================================
// Cấu hình seed
// ============================================================================
const PASSWORD = 'Password123!';
const USER_COUNT = 50; // 32 candidate + 18 employer
const SUB_COUNT = 120;
const SEED_PAYOS_PREFIX = 'SEED-';

/** Số lượng sub theo trạng thái — tổng phải = SUB_COUNT. */
const STATUS_MIX = { active: 40, expired: 42, cancelled: 26, pending: 12 } as const;

// UUID cố định — khớp với scripts/seed-plans.ts để re-seed không orphan FK.
const PLAN_SEEDS = [
  {
    id: 'ae5cd872-6761-441d-be9e-116ea82bcce3',
    code: 'free',
    name: 'Free Plan',
    description: 'Phù hợp với người mới bắt đầu tìm việc, cung cấp các công cụ cần thiết để hỗ trợ quá trình ứng tuyển và cải thiện CV.',
    priceVnd: '0',
    durationDays: 30,
    features: { job_post: 5, ai_cv_parsed: 5, ai_cv_analysis: 10, ai_cv_match: 10, job_generation: 5 },
    isActive: true,
  },
  {
    id: '451e9023-d441-408c-9c8d-4fcc4143f9fd',
    code: 'premium',
    name: 'Premium Plan',
    description: 'Phù hợp với người tìm việc thường xuyên, hỗ trợ bạn sử dụng các công cụ ứng tuyển và tối ưu CV hiệu quả hơn.',
    priceVnd: '2000',
    durationDays: 30,
    features: { job_post: 10, ai_cv_parsed: 15, ai_cv_analysis: 30, ai_cv_match: 20, job_generation: 10 },
    isActive: true,
  },
  {
    id: '7e4ad1ce-1547-44f1-8840-ca64d4deb0ab',
    code: 'professional',
    name: 'Professional Plan',
    description: 'Phù hợp với người đang tích cực tìm việc và cần sử dụng thường xuyên các công cụ hỗ trợ ứng tuyển và phân tích CV.',
    priceVnd: '3000',
    durationDays: 30,
    features: { job_post: 30, ai_cv_parsed: 30, ai_cv_analysis: 60, ai_cv_match: 40, job_generation: 30 },
    isActive: true,
  },
  {
    id: '3b7f6a2c-8d41-4e59-9b2a-6c8d0f1e2a3b',
    code: 'premium-yearly',
    name: 'Premium Plan',
    description: 'Phiên bản năm của gói Premium — giá 10x tháng, tặng 2 tháng.',
    priceVnd: '4000',
    durationDays: 365,
    features: { job_post: 12, ai_cv_parsed: 18, ai_cv_analysis: 36, ai_cv_match: 24, job_generation: 12 },
    isActive: true,
  },
  {
    id: '5d8e9f0a-1b2c-4d3e-8f4a-7b6c5d4e3f2a',
    code: 'professional-yearly',
    name: 'Professional Plan',
    description: 'Phiên bản năm của gói Professional — giá 10x tháng, tặng 2 tháng.',
    priceVnd: '5000',
    durationDays: 365,
    features: { job_post: 36, ai_cv_parsed: 36, ai_cv_analysis: 72, ai_cv_match: 48, job_generation: 36 },
    isActive: true,
  },
] as const;

// ============================================================================
// RNG seed cố định (LCG) — chạy lại ra đúng bộ dữ liệu cũ
// ============================================================================
let rngState = 42;
const rand = (): number => {
  rngState = (rngState * 1664525 + 1013904223) % 4294967296;
  return rngState / 4294967296;
};
const randInt = (min: number, max: number): number =>
  Math.floor(rand() * (max - min + 1)) + min;
const pickOne = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];

function shuffled<T>(arr: readonly T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ============================================================================
// Dữ liệu tên / địa chỉ Việt Nam
// ============================================================================
const HO = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý'];
const TEN_DEM = ['Văn', 'Thị', 'Hữu', 'Minh', 'Thanh', 'Ngọc', 'Đức', 'Tuấn', 'Lan', 'Mai', 'Kim', 'Gia', 'Bảo', 'Hà'];
const TEN = ['An', 'Bình', 'Cường', 'Dũng', 'Giang', 'Hùng', 'Hạnh', 'Khánh', 'Long', 'Mỹ', 'Nam', 'Oanh', 'Phúc', 'Quân', 'Sơn', 'Trang', 'Tuấn', 'Vy', 'Yến', 'Nhi', 'Hải', 'Hương', 'Khoa', 'Linh'];
const CITIES = ['Hà Nội', 'TP. Hồ Chí Minh', 'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Bình Dương', 'Đồng Nai', 'Khánh Hòa'];
const SCHOOLS = ['Đại học Bách Khoa Hà Nội', 'Đại học FPT', 'Đại học Kinh tế Quốc dân', 'Đại học UEH', 'Đại học Bưu chính Viễn thông', 'Đại học Khoa học Tự nhiên'];
const COMPANIES = ['TechNova Solutions', 'FPT Software', 'Viettel Digital', 'VNG Corporation', 'Tiki Corporation', 'KMS Technology', 'NashTech', 'Haravan', 'Got It Inc', 'LazyLoop Studio'];

const makeFullName = (): string =>
  `${pickOne(HO)} ${pickOne(TEN_DEM)} ${pickOne(TEN)}`;

const main = async (): Promise<void> => {
  // ==========================================================================
  // 0. Replace-mode — xoá dữ liệu seed LẦN TRƯỚC do chính script này tạo
  //    (payos_order_id 'SEED-%' / order_code 'SEEDPAY-%') để re-seed an toàn.
  //    KHÔNG đụng dữ liệu thật của user (payment thật có orderCode PayOS số).
  //    Thứ tự: payments trước (FK → subscriptions, NO ACTION).
  // ==========================================================================
  const deletedPayments = await db
    .delete(payments)
    .where(like(payments.orderCode, 'SEEDPAY-%'))
    .returning({ id: payments.id });
  const deletedSubs = await db
    .delete(subscriptions)
    .where(like(subscriptions.payosOrderId, `${SEED_PAYOS_PREFIX}%`))
    .returning({ id: subscriptions.id });

  if (deletedSubs.length > 0) {
    logger.info(
      `Replace-mode: xoá ${deletedSubs.length} sub + ${deletedPayments.length} payment seed cũ`,
    );
  }

  // ==========================================================================
  // 1. Upsert 5 gói — target unique `code` (DB có thể có row cùng code nhưng
  //    UUID khác, vd 'free' tạo tay từ Admin → upsert theo id sẽ 23505)
  // ==========================================================================
  await db
    .insert(plans)
    .values(PLAN_SEEDS.map((p) => ({ ...p })))
    .onConflictDoUpdate({
      target: plans.code,
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        priceVnd: sql`excluded.price_vnd`,
        durationDays: sql`excluded.duration_days`,
        features: sql`excluded.features`,
        isActive: sql`excluded.is_active`,
      },
    });

  const planRows = await db
    .select({
      id: plans.id,
      code: plans.code,
      priceVnd: plans.priceVnd,
      durationDays: plans.durationDays,
    })
    .from(plans);
  // Chỉ seed sub cho 5 gói của seed (đảm bảo price/duration khớp).
  const seedCodes = new Set<string>(PLAN_SEEDS.map((p) => p.code));
  const usablePlans = planRows.filter((p) => seedCodes.has(p.code));
  if (usablePlans.length !== PLAN_SEEDS.length) {
    throw new Error(`Chỉ tìm thấy ${usablePlans.length}/${PLAN_SEEDS.length} gói seed — kiểm tra DB`);
  }

  // ==========================================================================
  // 2. Users + profiles (50)
  // ==========================================================================
  const passwordHash = bcrypt.hashSync(PASSWORD, 10);
  const userRows = Array.from({ length: USER_COUNT }, (_, i) => {
    const role = i < 32 ? ('candidate' as const) : ('employer' as const);
    const nn = String((role === 'candidate' ? i + 1 : i - 31)).padStart(3, '0');
    const createdAt = dayjs().subtract(randInt(30, 200), 'day').toDate();
    return {
      email: `seed.${role}.${nn}@jobmatch.test`,
      passwordHash,
      role,
      status: 'active' as const,
      emailVerifiedAt: createdAt,
      createdAt,
      updatedAt: createdAt,
    };
  });

  let insertedUsers = await db
    .insert(users)
    .values(userRows)
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id, email: users.email, role: users.role });

  if (insertedUsers.length === 0) {
    // Re-run: toàn bộ user seed đã tồn tại → query lại theo email
    insertedUsers = await db
      .select({ id: users.id, email: users.email, role: users.role })
      .from(users)
      .where(inArray(users.email, userRows.map((u) => u.email)));
  }

  if (insertedUsers.length === 0) {
    throw new Error('Không tìm/tạo được user seed nào');
  }

  const profileRows = insertedUsers.map((u) => {
    const city = pickOne(CITIES);
    const handle = u.email.split('@')[0];
    const birthday = `${randInt(1985, 2003)}-${String(randInt(1, 12)).padStart(2, '0')}-${String(randInt(1, 28)).padStart(2, '0')}`;
    return {
      userId: u.id,
      fullName: makeFullName(),
      // Avatar minh hoạ (DiceBear — SVG sinh theo email, ổn định giữa các lần chạy)
      avatarUrl: `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(u.email)}&backgroundColor=b6e3f4,c0aede,d1d4f9,ffd5dc,ffdfbf`,
      phone: `09${randInt(10000000, 99999999)}`,
      location: { city },
      social:
        u.role === 'candidate'
          ? { github: `github.com/${handle}` }
          : { linkedin: `linkedin.com/company/${handle}` },
      preferences: {},
      metadata:
        u.role === 'candidate'
          ? { school: pickOne(SCHOOLS), birthday }
          : { work: pickOne(COMPANIES) },
    };
  });

  // Upsert — re-seed cập nhật avatar/tên cho user seed đã tồn tại.
  await db
    .insert(userProfiles)
    .values(profileRows)
    .onConflictDoUpdate({
      target: userProfiles.userId,
      set: {
        fullName: sql`excluded.full_name`,
        avatarUrl: sql`excluded.avatar_url`,
        phone: sql`excluded.phone`,
        location: sql`excluded.location`,
        social: sql`excluded.social`,
        metadata: sql`excluded.metadata`,
      },
    });

  logger.info(`✅ Users: ${insertedUsers.length} (profiles: ${profileRows.length})`);

  // ==========================================================================
  // 3. Subscriptions (120) — đa dạng trạng thái + rải trong 6 tháng
  //    Ràng buộc 0043: mỗi user tối đa 1 sub 'active'.
  // ==========================================================================
  type SubSeed = {
    userId: string;
    planId: string;
    status: 'active' | 'expired' | 'cancelled' | 'pending';
    startedAt: Date;
    expiresAt: Date;
    autoRenew: boolean;
    payosOrderId: string;
    createdAt: Date;
  };

  const subSeeds: SubSeed[] = [];
  let seq = 0;

  const makeSub = (
    userId: string,
    status: SubSeed['status'],
    backDays: number, // startedAt = now - backDays
  ): SubSeed => {
    const plan = pickOne(usablePlans);
    const startedAt = dayjs().subtract(backDays, 'day');
    const row: SubSeed = {
      userId,
      planId: plan.id,
      status,
      startedAt: startedAt.toDate(),
      expiresAt: startedAt.add(plan.durationDays, 'day').toDate(),
      autoRenew: status === 'active' ? rand() < 0.35 : false,
      payosOrderId: `${SEED_PAYOS_PREFIX}${String(++seq).padStart(4, '0')}`,
      createdAt: startedAt.toDate(),
    };
    return row;
  };

  // --- active: 40 user KHÁC NHAU (tuân thủ uniq_one_active_sub_per_user) ---
  const activeUsers = shuffled(insertedUsers).slice(0, STATUS_MIX.active);
  for (const u of activeUsers) {
    subSeeds.push(makeSub(u.id, 'active', randInt(1, 25)));
  }

  // --- expired: startedAt lùi xa hơn duration → đã quá hạn tự nhiên ---
  for (let i = 0; i < STATUS_MIX.expired; i++) {
    const u = pickOne(insertedUsers);
    const plan = usablePlans[randInt(0, usablePlans.length - 1)];
    subSeeds.push(
      makeSub(u.id, 'expired', plan.durationDays + randInt(5, 100)),
    );
  }

  // --- cancelled: rải 5-150 ngày trước (đã bị thay bởi gói mới) ---
  for (let i = 0; i < STATUS_MIX.cancelled; i++) {
    subSeeds.push(makeSub(pickOne(insertedUsers).id, 'cancelled', randInt(5, 150)));
  }

  // --- pending: rải đều trong 6 tháng (pending = user tạo lệnh thanh toán
  //     rồi bỏ dở — không phải lúc nào cũng "mới") ---
  for (let i = 0; i < STATUS_MIX.pending; i++) {
    subSeeds.push(makeSub(pickOne(insertedUsers).id, 'pending', randInt(0, 150)));
  }

  const insertedSubs = await db
    .insert(subscriptions)
    .values(subSeeds)
    .returning({
      id: subscriptions.id,
      userId: subscriptions.userId,
      planId: subscriptions.planId,
      status: subscriptions.status,
      startedAt: subscriptions.startedAt,
      payosOrderId: subscriptions.payosOrderId,
    });

  logger.info(`✅ Subscriptions: ${insertedSubs.length}`);

  // ==========================================================================
  // 4. Payments 'paid' — tương ứng sub đã kích hoạt (trừ pending)
  //    → Plans thấy doanh thu thật, Payments có dữ liệu.
  // ==========================================================================
  const planMeta = new Map(usablePlans.map((p) => [p.id, p]));
  const paymentRows = insertedSubs
    .filter((s) => s.status !== 'pending')
    .map((s, i) => {
      const plan = planMeta.get(s.planId)!;
      return {
        userId: s.userId,
        planId: s.planId,
        subscriptionId: s.id,
        amountVnd: plan.priceVnd,
        orderCode: `SEEDPAY-${String(i + 1).padStart(5, '0')}`,
        payosTxnId: null,
        status: 'paid' as const,
        rawResponse: null,
        createdAt: s.startedAt,
        updatedAt: s.startedAt,
      };
    });

  if (paymentRows.length > 0) {
    // Không dùng ON CONFLICT: DB thực tế chưa có unique index trên
    // order_code (schema khai .unique() nhưng migration chưa tạo) →
    // 42P10. Đã an toàn vì replace-mode xoá sạch SEEDPAY-% trước khi insert.
    await db.insert(payments).values(paymentRows);
  }

  logger.info(`✅ Payments (paid): ${paymentRows.length}`);

  // ==========================================================================
  // 5. Tổng kết
  // ==========================================================================
  logger.info('─── Seed billing hoàn tất ─────────────────────────');
  logger.info(`Plans:          ${PLAN_SEEDS.length} (upsert)`);
  logger.info(`Users:          ${insertedUsers.length} (${USER_COUNT - insertedUsers.length} đã tồn tại)`);
  logger.info(`Subscriptions:  ${insertedSubs.length} (active ${STATUS_MIX.active} / expired ${STATUS_MIX.expired} / cancelled ${STATUS_MIX.cancelled} / pending ${STATUS_MIX.pending})`);
  logger.info(`Payments:       ${paymentRows.length} (status=paid)`);
  logger.info(`Đăng nhập thử:  seed.candidate.001@jobmatch.test / ${PASSWORD}`);

  await pool.end();
};

main().catch((err) => {
  logger.fatal({ err }, 'Seed billing failed');
  void pool.end();
  process.exit(1);
});
