/**
 * Company service — business logic cho CRUD + lifecycle status
 */
import { db } from '../config/database';
import { companies, companyMembers, jobs, notifications, users } from '../db/schema';
import { eq, and, ne, ilike, desc, count, inArray, sql } from 'drizzle-orm';
import type { Company, CompanyAdminSummary, CompanyStatus } from '../interface/company';
import { AppError } from '../middleware/errorHandler';
import type {
  CreateCompanyInput,
  UpdateCompanyInput,
  ListCompaniesQuery,
} from '../interface/company';
import { companyMemberService } from './companyMember.service';
import { notificationService } from './notification.service';

/** Type cho 1 row notification — dùng emit sau commit (socket không rollback được). */
type NotificationRow = typeof notifications.$inferSelect;

/**
 * Tạo slug thân thiện URL + hỗ trợ tiếng Việt có dấu.
 * "Công ty FPT" -> "cong-ty-fpt"
 */
const slugify = (str: string): string =>
  str
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // bỏ dấu thanh (combining diacritical marks)
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Sinh slug không trùng; nếu name không còn ký tự latin thì fallback */
const uniqueSlug = async (name: string): Promise<string> => {
  const base = slugify(name) || `cty-${Date.now()}`;
  let slug = base;
  let n = 1;
  // eslint-disable-next-line no-await-in-loop
  while (
    await db.query.companies.findFirst({
      where: eq(companies.slug, slug),
      columns: { id: true },
    })
  ) {
    n += 1;
    slug = `${base}-${n}`;
  }
  return slug;
};

/** Gắn thêm danh sách job đang live cho trang profile công ty */
const withLiveJobs = async (company: Company) => {
  const companyJobs = await db.query.jobs.findMany({
    where: and(eq(jobs.companyId, company.id), eq(jobs.status, 'live')),
    orderBy: [desc(jobs.publishedAt)],
    limit: 10,
    columns: {
      id: true,
      title: true,
      slug: true,
      jobLevel: true,
      jobType: true,
      salaryMin: true,
      salaryMax: true,
      location: true,
      publishedAt: true,
    },
  });
  return { ...company, jobs: companyJobs };
};

export const companyService = {
  /**
   * List + search/filter + phân trang.
   * Mặc định chỉ trả về company `active` (ẩn banned/removed khỏi public);
   * admin có thể truyền ?status để xem nhóm khác.
   */
  list: async (q: ListCompaniesQuery, viewerRole?: string) => {
    const { search, industry, sizeRange, status, page, limit } = q;

    

    const conditions = [];
    if (search) conditions.push(ilike(companies.name, `%${search}%`));
    if (industry) conditions.push(eq(companies.industry, industry));
    if (sizeRange) conditions.push(eq(companies.sizeRange, sizeRange));
    if (viewerRole === 'admin') { if (status) conditions.push(eq(companies.status, status)); } else { conditions.push(eq(companies.status, 'active')); }
    const where = and(...conditions);

    const offset = (page - 1) * limit;
    const [rows, countRes] = await Promise.all([
      db.query.companies.findMany({
        where,
        orderBy: [desc(companies.createdAt)],
        limit,
        offset,
      }),
      db.select({ count: count() }).from(companies).where(where),
    ]);

    // Lấy email liên hệ thật từ users (createdBy hoặc owner từ companyMembers)
    const creatorIds = rows.map((r) => r.createdBy).filter((id): id is string => Boolean(id));
    const compIds = rows.map((r) => r.id);

    let userEmailMap = new Map<string, string>();
    if (creatorIds.length > 0) {
      const creatorUsers = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(inArray(users.id, creatorIds));
      userEmailMap = new Map(creatorUsers.map((u) => [u.id, u.email]));
    }

    let memberEmailMap = new Map<string, string>();
    if (compIds.length > 0) {
      const ownerMembers = await db
        .select({ companyId: companyMembers.companyId, email: users.email })
        .from(companyMembers)
        .innerJoin(users, eq(companyMembers.userId, users.id))
        .where(and(
          inArray(companyMembers.companyId, compIds),
          eq(companyMembers.status, 'active'),
          eq(companyMembers.role, 'owner'),
        ));
      memberEmailMap = new Map(ownerMembers.map((m) => [m.companyId, m.email]));
    }

    const jobStats = viewerRole === 'admin' && compIds.length > 0
      ? await db
          .select({
            companyId: jobs.companyId,
            jobCount: count(),
            liveJobCount: sql<number>`count(*) filter (where ${jobs.status} = 'live')::int`,
          })
          .from(jobs)
          .where(inArray(jobs.companyId, compIds))
          .groupBy(jobs.companyId)
      : [];
    const jobStatsMap = new Map(jobStats.map((row) => [row.companyId, row]));

    const items = rows.map((comp) => {
      const realEmail =
        memberEmailMap.get(comp.id) ||
        (comp.createdBy ? userEmailMap.get(comp.createdBy) : null) ||
        (comp.metadata && typeof comp.metadata === 'object' && 'email' in comp.metadata ? String(comp.metadata.email) : null) ||
        null;
      const companyJobStats = jobStatsMap.get(comp.id);

      return {
        ...comp,
        email: realEmail,
        ...(viewerRole === 'admin' && {
          jobCount: companyJobStats?.jobCount ?? 0,
          liveJobCount: companyJobStats?.liveJobCount ?? 0,
        }),
      };
    });

    const total = Number(countRes[0]?.count ?? 0);
    return { items, total, page, limit };
  },

  /** Global counts and filter options for the admin company directory. */
  getAdminSummary: async (): Promise<CompanyAdminSummary> => {
    const [rows, industryRows, sizeRows] = await Promise.all([
      db
        .select({ status: companies.status, count: count() })
        .from(companies)
        .groupBy(companies.status),
      db
        .select({ value: companies.industry })
        .from(companies)
        .groupBy(companies.industry)
        .orderBy(companies.industry),
      db
        .select({ value: companies.sizeRange })
        .from(companies)
        .groupBy(companies.sizeRange)
        .orderBy(companies.sizeRange),
    ]);

    const byStatus: Record<CompanyStatus, number> = {
      active: 0,
      banned: 0,
      removed: 0,
    };
    let total = 0;
    for (const row of rows) {
      byStatus[row.status] = row.count;
      total += row.count;
    }

    const industries = industryRows
      .map((row) => row.value)
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
    const sizeRanges = sizeRows
      .map((row) => row.value)
      .filter((value): value is string => typeof value === 'string' && value.trim().length > 0);

    return { total, byStatus, industries, sizeRanges };
  },

  /**
   * Chi tiết theo id + jobs liên quan.
   * `includeJobs: false` → bỏ qua query jobs (dành cho trang chỉ cần profile,
   * vd quản lý thành viên / hồ sơ công ty). Mặc định (undefined/true) giữ nguyên
   * hành vi cũ: gắn 10 jobs live mới nhất.
   */
  getById: async (id: string, opts?: { includeJobs?: boolean }) => {
    const company = await db.query.companies.findFirst({ where: eq(companies.id, id) });
    if (!company) return null;
    if (opts?.includeJobs === false) return company;
    return withLiveJobs(company);
  },

  /** Chi tiết theo slug + jobs liên quan */
  getBySlug: async (slug: string) => {
    const company = await db.query.companies.findFirst({ where: eq(companies.slug, slug) });
    if (!company) return null;
    return withLiveJobs(company);
  },

  /** Tạo công ty mới — slug tự sinh, status mặc định 'active', createdBy từ user đăng nhập.
   *  Đồng thời insert user tạo thành owner (role=owner, status=active) trong company_members
   *  trong cùng 1 transaction (atomic: insert company fail → không insert member).
   *
   *  Ngoài ra: nếu user đang có pending invite ở company khác, tự động cancel
   *  các invite đó (status: pending → auto_cancelled) — vì user vừa trở thành active
   *  ở company mới, các invite kia không thể accept được nữa. Để tránh để user
   *  thấy "stuck" pending invite mãi.
   *  Đồng thời notify các owner đã mời biết invite bị cancel.
   */
  create: async (input: CreateCompanyInput, userId: string): Promise<Company> => {
    const existing = await companyMemberService.findMembershipByUserId(userId);
    if (existing) {
      throw new AppError(409, 'ALREADY_IN_COMPANY', 'Bạn đã thuộc một công ty khác, không thể tạo công ty mới');
    }

    const slug = await uniqueSlug(input.name);
    const emittedNotifs: NotificationRow[] = [];
    const result = await db.transaction(async (tx) => {
      const [company] = await tx
        .insert(companies)
        .values({
          name: input.name,
          slug,
          logoUrl: input.logoUrl,
          description: input.description,
          industry: input.industry,
          sizeRange: input.sizeRange,
          website: input.website,
          social: input.social,
          address: input.address,
          metadata: input.metadata ?? {},
          createdBy: userId,
        })
        .returning();
      // Tự thêm user tạo làm owner active (cùng tx → atomic với company)
      await companyMemberService.addOwner(tx, company.id, userId);

      // Auto-cancel pending invites cũ ở company khác (nếu có) + notify
      // inviter của mỗi invite bị cancel.
      const cancelledRows = await tx
        .update(companyMembers)
        .set({
          status: 'auto_cancelled',
          respondedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(
          eq(companyMembers.userId, userId),
          eq(companyMembers.status, 'pending'),
          ne(companyMembers.companyId, company.id),
        ))
        .returning();

      for (const row of cancelledRows) {
        if (!row.invitedBy) continue; // invite không có inviter thì skip
        const notif = await notificationService.createInTx(tx, {
          userId: row.invitedBy,
          type: 'system',
          title: 'Lời mời tham gia công ty đã bị huỷ',
          message: 'Lời mời tham gia công ty của bạn đã tự động huỷ do thành viên đã tạo doanh nghiệp riêng',
          payload: {
            kind: 'invite_auto_cancelled_on_create_company',
            // companyId = company bị ảnh hưởng (cancelled invite thuộc company nào)
            // → FE listener dùng để match với currentCompanyId và reload list.
            companyId: row.companyId,
            cancelledUserId: userId,
            cancelledCompanyId: row.companyId,
            reason: 'invited_user_created_their_own_company',
          },
        });
        if (notif) emittedNotifs.push(notif);
      }

      return company;
    });

    // Emit socket sau khi tx commit thành công.
    for (const notif of emittedNotifs) {
      notificationService.emit(notif);
    }

    return result;
  },

  /** Cập nhật (slug giữ nguyên để không gãy link cũ) */
  update: async (id: string, input: UpdateCompanyInput): Promise<Company | null> => {
    const [company] = await db
      .update(companies)
      .set(input)
      .where(eq(companies.id, id))
      .returning();
    return company ?? null;
  },

  /** Admin đổi lifecycle status (active / banned / removed) */
  updateStatus: async (id: string, status: CompanyStatus): Promise<Company | null> => {
    const [company] = await db
      .update(companies)
      .set({ status })
      .where(eq(companies.id, id))
      .returning();
    return company ?? null;
  },
};



