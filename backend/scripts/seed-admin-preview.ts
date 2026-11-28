/**
 * Dev-only, idempotent data for previewing the admin dashboard and directories.
 *
 * Prerequisite: run `npm run db:seed:plans` once to create the plan catalog.
 * Run: `npm run db:seed:admin-preview`
 *
 * This only creates/updates accounts and rows with the admin-preview seed
 * emails, company slugs, job slugs, payment order codes and interview tokens.
 */
import 'dotenv/config';
import bcrypt from 'bcrypt';
import dayjs from 'dayjs';
import { and, eq, sql } from 'drizzle-orm';
import { db, pool } from '../src/config/database';
import {
  applications,
  companies,
  companyMembers,
  cvs,
  interviews,
  jobs,
  payments,
  plans,
  subscriptions,
  users,
  userProfiles,
} from '../src/db/schema';
import { logger } from '../src/config/logger';

const PASSWORD = 'Preview@1234';
const now = new Date();
const atDaysAgo = (days: number): Date => dayjs(now).subtract(days, 'day').toDate();
const atDaysFromNow = (days: number): Date => dayjs(now).add(days, 'day').toDate();

type PreviewUser = {
  email: string;
  role: 'candidate' | 'employer';
  status: 'active' | 'pending' | 'suspended' | 'banned';
  fullName: string;
  phone: string;
  city: string;
  district: string;
  createdDaysAgo: number;
  forcePassword?: boolean;
};

const USER_SEEDS: PreviewUser[] = [
  {
    email: 'seed.employer.001@jobmatch.test',
    role: 'employer',
    status: 'active',
    fullName: 'Nguyễn Minh Khang',
    phone: '0901001001',
    city: 'TP. Hồ Chí Minh',
    district: 'Quận 1',
    createdDaysAgo: 120,
  },
  {
    email: 'e2e-employer@jobmatch.vn',
    role: 'employer',
    status: 'active',
    fullName: 'Trần Thị Employer',
    phone: '0901001002',
    city: 'TP. Hồ Chí Minh',
    district: 'Quận 3',
    createdDaysAgo: 100,
  },
  {
    email: 'admin.preview.employer.003@jobmatch.test',
    role: 'employer',
    status: 'active',
    fullName: 'Lê Quốc Bảo',
    phone: '0901001003',
    city: 'Hà Nội',
    district: 'Cầu Giấy',
    createdDaysAgo: 75,
    forcePassword: true,
  },
  {
    email: 'admin.preview.employer.004@jobmatch.test',
    role: 'employer',
    status: 'active',
    fullName: 'Phạm Thu Hà',
    phone: '0901001004',
    city: 'Đà Nẵng',
    district: 'Hải Châu',
    createdDaysAgo: 50,
    forcePassword: true,
  },
  {
    email: 'admin.preview.employer.005@jobmatch.test',
    role: 'employer',
    status: 'active',
    fullName: 'Vũ Anh Tuấn',
    phone: '0901001005',
    city: 'Hà Nội',
    district: 'Nam Từ Liêm',
    createdDaysAgo: 35,
    forcePassword: true,
  },
  {
    email: 'admin.preview.employer.006@jobmatch.test',
    role: 'employer',
    status: 'active',
    fullName: 'Nguyễn Minh Khang',
    phone: '0901001006',
    city: 'TP. Hồ Chí Minh',
    district: 'Quận 1',
    createdDaysAgo: 120,
    forcePassword: true,
  },
  ...[
    ['Nguyễn Hoàng An', 'TP. Hồ Chí Minh', 'Quận 1'],
    ['Trần Ngọc Bình', 'Hà Nội', 'Ba Đình'],
    ['Lê Minh Châu', 'Đà Nẵng', 'Hải Châu'],
    ['Phạm Gia Dũng', 'TP. Hồ Chí Minh', 'Bình Thạnh'],
    ['Võ Thanh Giang', 'Hà Nội', 'Cầu Giấy'],
    ['Đỗ Bảo Hạnh', 'Cần Thơ', 'Ninh Kiều'],
    ['Bùi Quốc Khánh', 'TP. Hồ Chí Minh', 'Quận 7'],
    ['Phan Mỹ Linh', 'Hà Nội', 'Đống Đa'],
  ].map(([fullName, city, district], index) => ({
    email: `admin.preview.candidate.${String(index + 1).padStart(3, '0')}@jobmatch.test`,
    role: 'candidate' as const,
    status: 'active' as const,
    fullName,
    phone: `091200${String(index + 1).padStart(4, '0')}`,
    city,
    district,
    createdDaysAgo: [3, 8, 15, 24, 38, 55, 80, 110][index],
    forcePassword: true,
  })),
  {
    email: 'admin.preview.candidate.pending@jobmatch.test',
    role: 'candidate',
    status: 'pending',
    fullName: 'Hoàng Minh Tâm',
    phone: '0912001010',
    city: 'Huế',
    district: 'Phú Hội',
    createdDaysAgo: 2,
    forcePassword: true,
  },
  {
    email: 'admin.preview.candidate.suspended@jobmatch.test',
    role: 'candidate',
    status: 'suspended',
    fullName: 'Đặng Hải Yến',
    phone: '0912001011',
    city: 'Hải Phòng',
    district: 'Lê Chân',
    createdDaysAgo: 45,
    forcePassword: true,
  },
  {
    email: 'admin.preview.candidate.banned@jobmatch.test',
    role: 'candidate',
    status: 'banned',
    fullName: 'Ngô Đức Long',
    phone: '0912001012',
    city: 'Bình Dương',
    district: 'Thủ Dầu Một',
    createdDaysAgo: 90,
    forcePassword: true,
  },
];

const COMPANY_SEEDS = [
  {
    name: 'VinTech Solutions',
    slug: 'vintech-solutions',
    ownerEmail: 'admin.preview.employer.006@jobmatch.test',
    status: 'active' as const,
    industry: 'Công nghệ thông tin',
    sizeRange: '100-500',
    website: 'https://vintech.example.test',
    address: {
      detail: 'Tòa nhà Bitexco, 2 Hải Triều',
      district: 'Quận 1',
      city: 'TP. Hồ Chí Minh',
    },
    description: 'Doanh nghiệp công nghệ phát triển nền tảng phần mềm và dịch vụ số.',
    foundedYear: 2015,
  },
  {
    name: 'Acme Vietnam',
    slug: 'acme-vietnam',
    ownerEmail: 'e2e-employer@jobmatch.vn',
    status: 'active' as const,
    industry: 'Information Technology',
    sizeRange: '50-100',
    website: 'https://acme.example.test',
    address: {
      detail: 'Tòa nhà E.Town, 364 Cộng Hòa',
      district: 'Tân Bình',
      city: 'TP. Hồ Chí Minh',
    },
    description: 'Công ty phần mềm tập trung vào sản phẩm web và nền tảng doanh nghiệp.',
    foundedYear: 2018,
  },
  {
    name: 'TechNova Global Solutions',
    slug: 'technova-global-solutions',
    ownerEmail: 'admin.preview.employer.003@jobmatch.test',
    status: 'active' as const,
    industry: 'Phát triển phần mềm',
    sizeRange: '100-500',
    website: 'https://technova.example.test',
    address: {
      detail: 'Tòa nhà CMC, 11 Duy Tân',
      district: 'Cầu Giấy',
      city: 'Hà Nội',
    },
    description: 'Đội ngũ phát triển sản phẩm cloud, dữ liệu và giải pháp AI.',
    foundedYear: 2016,
  },
  {
    name: 'Northstar Digital',
    slug: 'admin-preview-northstar-digital',
    ownerEmail: 'admin.preview.employer.004@jobmatch.test',
    status: 'banned' as const,
    industry: 'Dịch vụ công nghệ',
    sizeRange: '20-50',
    website: 'https://northstar.example.test',
    address: {
      detail: 'Tòa nhà Indochina Plaza, 241 Xuân Thủy',
      district: 'Cầu Giấy',
      city: 'Hà Nội',
    },
    description: 'Hồ sơ demo công ty bị khóa để kiểm tra bộ lọc trạng thái quản trị.',
    foundedYear: 2020,
  },
  {
    name: 'Lotus Data Lab',
    slug: 'admin-preview-lotus-data-lab',
    ownerEmail: 'admin.preview.employer.005@jobmatch.test',
    status: 'removed' as const,
    industry: 'Phân tích dữ liệu',
    sizeRange: '10-20',
    website: 'https://lotus.example.test',
    address: {
      detail: 'Tòa nhà Sông Đà, đường Phạm Hùng',
      district: 'Nam Từ Liêm',
      city: 'Hà Nội',
    },
    description: 'Hồ sơ demo công ty đã gỡ để kiểm tra trạng thái removed.',
    foundedYear: 2021,
  },
];

const JOB_SEEDS = [
  { slug: 'admin-preview-vintech-backend', companySlug: 'vintech-solutions', title: 'Senior Backend Engineer', status: 'live', level: 'senior', type: 'full-time', city: 'TP. Hồ Chí Minh', district: 'Quận 1', workType: 'hybrid', hiringStatus: 'urgent', daysAgo: 8, salaryMin: '40000000', salaryMax: '65000000' },
  { slug: 'admin-preview-vintech-data', companySlug: 'vintech-solutions', title: 'Data Analyst', status: 'live', level: 'mid', type: 'full-time', city: 'TP. Hồ Chí Minh', district: 'Quận 1', workType: 'onsite', hiringStatus: 'active', daysAgo: 18, salaryMin: '22000000', salaryMax: '35000000' },
  { slug: 'admin-preview-vintech-designer', companySlug: 'vintech-solutions', title: 'Product Designer', status: 'live', level: 'mid', type: 'full-time', city: 'TP. Hồ Chí Minh', district: 'Quận 1', workType: 'hybrid', hiringStatus: 'normal', daysAgo: 36, salaryMin: '25000000', salaryMax: '40000000' },
  { slug: 'admin-preview-acme-frontend', companySlug: 'acme-vietnam', title: 'Frontend Developer (Vue.js)', status: 'live', level: 'mid', type: 'full-time', city: 'TP. Hồ Chí Minh', district: 'Tân Bình', workType: 'onsite', hiringStatus: 'active', daysAgo: 5, salaryMin: '25000000', salaryMax: '40000000' },
  { slug: 'admin-preview-acme-qa', companySlug: 'acme-vietnam', title: 'QA Automation Engineer', status: 'pending', level: 'senior', type: 'full-time', city: 'TP. Hồ Chí Minh', district: 'Tân Bình', workType: 'hybrid', hiringStatus: 'normal', daysAgo: 2, salaryMin: '30000000', salaryMax: '45000000' },
  { slug: 'admin-preview-acme-ml', companySlug: 'acme-vietnam', title: 'Machine Learning Engineer', status: 'ai_flagged', level: 'senior', type: 'full-time', city: 'TP. Hồ Chí Minh', district: 'Tân Bình', workType: 'onsite', hiringStatus: 'normal', daysAgo: 4, salaryMin: '45000000', salaryMax: '70000000' },
  { slug: 'admin-preview-acme-data-engineer', companySlug: 'acme-vietnam', title: 'Data Engineer', status: 'ai_scanning', level: 'mid', type: 'full-time', city: 'TP. Hồ Chí Minh', district: 'Tân Bình', workType: 'hybrid', hiringStatus: 'normal', daysAgo: 1, salaryMin: '30000000', salaryMax: '48000000' },
  { slug: 'admin-preview-acme-intern', companySlug: 'acme-vietnam', title: 'UI/UX Design Intern', status: 'draft', level: 'intern', type: 'internship', city: 'TP. Hồ Chí Minh', district: 'Tân Bình', workType: 'onsite', hiringStatus: 'normal', daysAgo: 3, salaryMin: '5000000', salaryMax: '8000000' },
  { slug: 'admin-preview-technova-devops', companySlug: 'technova-global-solutions', title: 'Cloud DevOps Engineer', status: 'live', level: 'senior', type: 'full-time', city: 'Hà Nội', district: 'Cầu Giấy', workType: 'remote', hiringStatus: 'active', daysAgo: 12, salaryMin: '40000000', salaryMax: '65000000' },
  { slug: 'admin-preview-technova-product', companySlug: 'technova-global-solutions', title: 'Product Manager', status: 'live', level: 'lead', type: 'full-time', city: 'Hà Nội', district: 'Cầu Giấy', workType: 'hybrid', hiringStatus: 'normal', daysAgo: 22, salaryMin: '45000000', salaryMax: '70000000' },
  { slug: 'admin-preview-technova-expired', companySlug: 'technova-global-solutions', title: 'Junior Java Developer', status: 'expired', level: 'junior', type: 'full-time', city: 'Hà Nội', district: 'Cầu Giấy', workType: 'onsite', hiringStatus: 'normal', daysAgo: 100, salaryMin: '15000000', salaryMax: '25000000' },
  { slug: 'admin-preview-northstar-live', companySlug: 'admin-preview-northstar-digital', title: 'Platform Engineer (Company Banned)', status: 'live', level: 'senior', type: 'full-time', city: 'Đà Nẵng', district: 'Hải Châu', workType: 'remote', hiringStatus: 'normal', daysAgo: 6, salaryMin: '35000000', salaryMax: '55000000' },
  { slug: 'admin-preview-lotus-closed', companySlug: 'admin-preview-lotus-data-lab', title: 'Data Scientist (Company Removed)', status: 'closed', level: 'mid', type: 'full-time', city: 'Hà Nội', district: 'Nam Từ Liêm', workType: 'onsite', hiringStatus: 'normal', daysAgo: 60, salaryMin: '28000000', salaryMax: '42000000' },
] as const;

const APPLICATION_STATUSES = [
  'pending',
  'viewed',
  'screening',
  'interview',
  'offered',
  'hired',
  'rejected',
  'withdrawn',
] as const;

const main = async (): Promise<void> => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Không chạy admin preview seed trong môi trường production.');
  }

  const [plan] = await db
    .select({
      id: plans.id,
      priceVnd: plans.priceVnd,
      durationDays: plans.durationDays,
    })
    .from(plans)
    .where(eq(plans.code, 'professional'))
    .limit(1);
  if (!plan) {
    throw new Error('Chưa có gói professional. Chạy `npm run db:seed:plans` trước.');
  }

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const userIds = new Map<string, string>();

  for (const [index, seed] of USER_SEEDS.entries()) {
    const createdAt = atDaysAgo(seed.createdDaysAgo);
    const verifiedAt = seed.status === 'pending' ? null : createdAt;
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, seed.email))
      .limit(1);

    let userId: string;
    if (existing) {
      await db
        .update(users)
        .set({
          role: seed.role,
          status: seed.status,
          emailVerifiedAt: verifiedAt,
          createdAt,
          updatedAt: now,
          deletedAt: null,
          ...(seed.forcePassword ? { passwordHash } : {}),
        })
        .where(eq(users.id, existing.id));
      userId = existing.id;
    } else {
      const [created] = await db
        .insert(users)
        .values({
          email: seed.email,
          passwordHash,
          role: seed.role,
          status: seed.status,
          emailVerifiedAt: verifiedAt,
          createdAt,
          updatedAt: now,
        })
        .returning({ id: users.id });
      userId = created.id;
    }

    await db
      .insert(userProfiles)
      .values({
        userId,
        fullName: seed.fullName,
        avatarUrl: `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(seed.email)}`,
        phone: seed.phone,
        location: {
          city: seed.city,
          district: seed.district,
          address: `${seed.district}, ${seed.city}`,
        },
        social: seed.role === 'candidate'
          ? { github: `https://github.com/admin-preview-${String(index + 1).padStart(2, '0')}` }
          : { linkedin: `https://linkedin.com/company/${seed.email.split('@')[0]}` },
        preferences: {},
        metadata: seed.role === 'candidate'
          ? { school: 'Đại học Bách Khoa', birthday: `${1994 + (index % 8)}-05-12` }
          : { work: 'Công nghệ thông tin' },
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          fullName: sql`excluded.full_name`,
          avatarUrl: sql`excluded.avatar_url`,
          phone: sql`excluded.phone`,
          location: sql`excluded.location`,
          social: sql`excluded.social`,
          preferences: sql`excluded.preferences`,
          metadata: sql`excluded.metadata`,
        },
      });

    userIds.set(seed.email, userId);
  }

  const companyIds = new Map<string, string>();
  const companyOwnerIds = new Map<string, string>();
  for (const seed of COMPANY_SEEDS) {
    const ownerId = userIds.get(seed.ownerEmail);
    if (!ownerId) throw new Error(`Missing preview owner: ${seed.ownerEmail}`);

    const values = {
      name: seed.name,
      slug: seed.slug,
      description: seed.description,
      industry: seed.industry,
      sizeRange: seed.sizeRange,
      website: seed.website,
      status: seed.status,
      logoUrl: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(seed.name)}`,
      social: {
        linkedin: `https://linkedin.com/company/${seed.slug}`,
        facebook: `https://facebook.com/${seed.slug}`,
      },
      address: seed.address,
      metadata: {
        foundedYear: seed.foundedYear,
        contactEmail: seed.ownerEmail,
        contactPhone: '02873001234',
      },
      createdBy: ownerId,
    };

    const [existing] = await db
      .select({ id: companies.id })
      .from(companies)
      .where(eq(companies.slug, seed.slug))
      .limit(1);
    const [company] = existing
      ? await db
          .update(companies)
          .set(values)
          .where(eq(companies.id, existing.id))
          .returning({ id: companies.id })
      : await db.insert(companies).values(values).returning({ id: companies.id });

    companyIds.set(seed.slug, company.id);

    const [activeOwner] = await db
      .select({ userId: companyMembers.userId })
      .from(companyMembers)
      .where(and(
        eq(companyMembers.companyId, company.id),
        eq(companyMembers.role, 'owner'),
        eq(companyMembers.status, 'active'),
      ))
      .limit(1);

    const [existingActiveMembership] = await db
      .select({ companyId: companyMembers.companyId })
      .from(companyMembers)
      .where(and(
        eq(companyMembers.userId, ownerId),
        eq(companyMembers.status, 'active'),
      ))
      .limit(1);

    if (
      (!existingActiveMembership || existingActiveMembership.companyId === company.id)
      && (!activeOwner || activeOwner.userId === ownerId)
    ) {
      await db
        .insert(companyMembers)
        .values({
          companyId: company.id,
          userId: ownerId,
          role: 'owner',
          status: 'active',
          respondedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [companyMembers.companyId, companyMembers.userId],
          set: {
            role: 'owner',
            status: 'active',
            respondedAt: now,
            endedAt: null,
            updatedAt: now,
          },
        });
    } else {
      logger.warn(
          {
            companySlug: seed.slug,
            activeOwnerId: activeOwner?.userId ?? null,
            ownerMembershipCompanyId: existingActiveMembership?.companyId ?? null,
          },
          'Keeping existing company memberships for preview company',
      );
    }

    companyOwnerIds.set(seed.slug, activeOwner?.userId ?? ownerId);
  }

  const jobIds = new Map<string, string>();
  for (const [index, seed] of JOB_SEEDS.entries()) {
    const companyId = companyIds.get(seed.companySlug);
    const ownerId = companyOwnerIds.get(seed.companySlug);
    if (!companyId || !ownerId) throw new Error(`Missing company for job ${seed.slug}`);

    const createdAt = atDaysAgo(seed.daysAgo);
    const isPublished = seed.status === 'live' || seed.status === 'expired' || seed.status === 'closed';
    const values = {
      companyId,
      postedBy: ownerId,
      assignedTo: ownerId,
      title: seed.title,
      slug: seed.slug,
      description: `${seed.title} cùng đội ngũ phát triển sản phẩm, cải thiện chất lượng và mở rộng nền tảng của công ty.`,
      requirements: `Có kinh nghiệm ${seed.level} phù hợp với vị trí; giao tiếp và phối hợp nhóm tốt; chủ động kiểm thử và cải thiện chất lượng công việc.`,
      benefits: 'Lương cạnh tranh, bảo hiểm đầy đủ, ngân sách học tập và chế độ làm việc linh hoạt.',
      jobLevel: seed.level,
      jobType: seed.type,
      industry: 'Công nghệ thông tin',
      salaryMin: seed.salaryMin,
      salaryMax: seed.salaryMax,
      salaryCurrency: 'VND',
      salaryVisible: true,
      location: {
        city: seed.city,
        district: seed.district,
        address: `${seed.district}, ${seed.city}`,
      },
      workType: seed.workType,
      experienceYearsMin: seed.level === 'intern' ? 0 : seed.level === 'junior' ? 1 : 3,
      experienceYearsMax: seed.level === 'intern' ? 1 : seed.level === 'senior' ? 8 : 5,
      requiredSkills: ['TypeScript', 'PostgreSQL', 'Git'],
      niceToHaveSkills: ['Docker', 'AWS'],
      deadline: seed.status === 'expired'
        ? atDaysAgo(3)
        : seed.status === 'closed'
          ? atDaysAgo(1)
          : atDaysFromNow(30),
      status: seed.status,
      hiringStatus: seed.hiringStatus,
      featured: index === 0,
      featuredUntil: index === 0 ? atDaysFromNow(20) : null,
      viewsCount: 85 + index * 23,
      appliesCount: 0,
      createdAt,
      updatedAt: now,
      publishedAt: isPublished ? dayjs(createdAt).add(1, 'day').toDate() : null,
      extraData: {
        paymentType: 'monthly',
        paymentTypeLabel: 'Theo tháng',
        teamMembers: [],
        shareChannels: { linkedin: true, facebook: false },
      },
    };

    const [existing] = await db
      .select({ id: jobs.id })
      .from(jobs)
      .where(eq(jobs.slug, seed.slug))
      .limit(1);
    const [job] = existing
      ? await db
          .update(jobs)
          .set(values)
          .where(eq(jobs.id, existing.id))
          .returning({ id: jobs.id })
      : await db.insert(jobs).values(values).returning({ id: jobs.id });
    jobIds.set(seed.slug, job.id);
  }

  const candidateSeeds = USER_SEEDS.filter((seed) => seed.email.includes('.candidate.'))
    .slice(0, APPLICATION_STATUSES.length);
  const applicationIds = new Map<string, string>();
  const visibleJobSlugs = JOB_SEEDS
    .filter((job) => job.status === 'live' && job.companySlug !== 'admin-preview-northstar-digital')
    .map((job) => job.slug);

  for (let index = 0; index < APPLICATION_STATUSES.length; index++) {
    const candidate = candidateSeeds[index];
    if (!candidate) throw new Error(`Missing candidate seed for application ${index + 1}`);
    const candidateId = userIds.get(candidate.email);
    const jobId = jobIds.get(visibleJobSlugs[index % visibleJobSlugs.length]);
    if (!candidateId || !jobId) throw new Error(`Missing application relation at index ${index}`);

    const fullName = candidate.fullName;
    const appliedAt = atDaysAgo([1, 4, 9, 15, 24, 43, 68, 96][index]);
    const cvTitle = `CV - ${fullName}`;
    const parsedData = {
      name: fullName,
      email: candidate.email,
      phone: candidate.phone,
      address: `${candidate.district}, ${candidate.city}`,
      summary: `${fullName} có kinh nghiệm phù hợp, chủ động học hỏi và mong muốn phát triển lâu dài trong lĩnh vực công nghệ.`,
      education: [{
        school: 'Đại học Bách Khoa',
        degree: 'Cử nhân Công nghệ thông tin',
        startDate: '2017',
        endDate: '2021',
      }],
      experience: [{
        company: 'Công ty Công nghệ Việt',
        position: 'Software Engineer',
        startDate: '2021',
        endDate: '2024',
        description: 'Phát triển API, phối hợp với nhóm sản phẩm và cải thiện chất lượng phần mềm.',
      }],
      skills: ['TypeScript', 'Node.js', 'PostgreSQL', 'Git'],
      languages: [{ name: 'Tiếng Anh', level: 'Intermediate' }],
    };

    const [existingCv] = await db
      .select({ id: cvs.id })
      .from(cvs)
      .where(and(eq(cvs.candidateId, candidateId), eq(cvs.title, cvTitle)))
      .limit(1);
    const cvValues = {
      candidateId,
      title: cvTitle,
      fileUrl: null,
      fileType: null,
      isPrimary: true,
      status: 'ready' as const,
      source: 'direct' as const,
      templateId: 1,
      parsedData,
      updatedAt: now,
    };
    const [cv] = existingCv
      ? await db
          .update(cvs)
          .set(cvValues)
          .where(eq(cvs.id, existingCv.id))
          .returning({ id: cvs.id })
      : await db.insert(cvs).values(cvValues).returning({ id: cvs.id });

    const status = APPLICATION_STATUSES[index];
    const reason: 'quota_exceeded' | 'failed' | 'success' =
      index === 0 ? 'quota_exceeded' : index === 6 ? 'failed' : 'success';
    const applicationValues = {
      candidateId,
      jobId,
      cvId: cv.id,
      cv: {
        title: cvTitle,
        url: null,
        candidateId,
        template: 1,
        parsedData,
      },
      coverLetter: `Kính gửi nhà tuyển dụng,\n\nTôi là ${fullName}, mong muốn ứng tuyển vị trí này. Kinh nghiệm và kỹ năng của tôi phù hợp với yêu cầu công việc. Tôi rất mong có cơ hội trao đổi thêm.\n\nTrân trọng,\n${fullName}`,
      status,
      stage: {
        pending: 'new',
        viewed: 'resume_review',
        screening: 'screening',
        interview: 'interview',
        offered: 'offer',
        hired: 'hired',
        rejected: 'rejected',
        withdrawn: 'withdrawn',
      }[status],
      aiMatchScore: reason === 'success' ? String(74 + (index * 3) % 25) : null,
      aiMatchReasoning: reason === 'success'
        ? {
            reason,
            matchedSkills: ['TypeScript', 'PostgreSQL'],
            missingSkills: ['AWS'],
            strengths: ['Kinh nghiệm phù hợp', 'Hồ sơ có thông tin đầy đủ'],
            concerns: ['Cần trao đổi thêm về phạm vi dự án'],
            rationale: 'Đánh giá demo dựa trên kỹ năng và kinh nghiệm trong hồ sơ.',
            experienceScore: 82,
            industryScore: 78,
            skillsScore: 88,
          }
        : { reason },
      isAnonymous: index === 7,
      appliedAt,
      updatedAt: dayjs(appliedAt).add(index % 4, 'day').toDate(),
      viewedAt: index === 0 || index === 7 ? null : dayjs(appliedAt).add(1, 'day').toDate(),
    };

    const [existingApplication] = await db
      .select({ id: applications.id })
      .from(applications)
      .where(and(eq(applications.cvId, cv.id), eq(applications.jobId, jobId)))
      .limit(1);
    const [application] = existingApplication
      ? await db
          .update(applications)
          .set(applicationValues)
          .where(eq(applications.id, existingApplication.id))
          .returning({ id: applications.id })
      : await db.insert(applications).values(applicationValues).returning({ id: applications.id });
    applicationIds.set(status, application.id);
  }

  const interviewSeeds = [
    {
      token: 'admin-preview-interview-confirmed',
      applicationStatus: 'interview',
      interviewerEmail: 'admin.preview.employer.006@jobmatch.test',
      scheduledAt: atDaysFromNow(2),
      durationMin: 60,
      interviewType: 'technical',
      status: 'confirmed',
      location: 'Online',
      meetingLink: 'https://example.test/meeting/admin-preview-1',
      confirmedAt: atDaysAgo(1),
    },
    {
      token: 'admin-preview-interview-completed',
      applicationStatus: 'offered',
      interviewerEmail: 'e2e-employer@jobmatch.vn',
      scheduledAt: atDaysAgo(7),
      durationMin: 45,
      interviewType: 'hr',
      status: 'completed',
      location: 'Tầng 8, Tòa nhà E.Town',
      meetingLink: null,
      confirmedAt: atDaysAgo(9),
    },
  ] as const;

  for (const seed of interviewSeeds) {
    const applicationId = applicationIds.get(seed.applicationStatus);
    const interviewerId = userIds.get(seed.interviewerEmail);
    if (!applicationId || !interviewerId) throw new Error(`Missing interview relation for ${seed.token}`);

    const values = {
      applicationId,
      interviewerId,
      interviewerName: USER_SEEDS.find((user) => user.email === seed.interviewerEmail)?.fullName ?? null,
      interviewerEmail: seed.interviewerEmail,
      interviewType: seed.interviewType,
      scheduledAt: seed.scheduledAt,
      durationMin: seed.durationMin,
      location: seed.location,
      meetingLink: seed.meetingLink,
      status: seed.status,
      confirmationToken: seed.token,
      confirmedAt: seed.confirmedAt,
      createdAt: atDaysAgo(10),
    };
    const [existing] = await db
      .select({ id: interviews.id })
      .from(interviews)
      .where(eq(interviews.confirmationToken, seed.token))
      .limit(1);
    if (existing) {
      await db.update(interviews).set(values).where(eq(interviews.id, existing.id));
    } else {
      await db.insert(interviews).values(values);
    }
  }

  const subscriptionSeeds = [
    { email: 'admin.preview.candidate.001@jobmatch.test', status: 'active' as const, daysAgo: 10, autoRenew: true },
    { email: 'admin.preview.candidate.002@jobmatch.test', status: 'expired' as const, daysAgo: plan.durationDays + 12, autoRenew: false },
    { email: 'admin.preview.candidate.003@jobmatch.test', status: 'cancelled' as const, daysAgo: plan.durationDays + 25, autoRenew: false },
    { email: 'admin.preview.candidate.004@jobmatch.test', status: 'pending' as const, daysAgo: 1, autoRenew: false },
  ];

  for (const [index, seed] of subscriptionSeeds.entries()) {
    const userId = userIds.get(seed.email);
    if (!userId) throw new Error(`Missing subscription user: ${seed.email}`);
    const startedAt = atDaysAgo(seed.daysAgo);
    const expiresAt = dayjs(startedAt).add(plan.durationDays, 'day').toDate();
    const payosOrderId = `ADMINPREVIEW-SUB-${String(index + 1).padStart(2, '0')}`;
    const [existing] = await db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(eq(subscriptions.payosOrderId, payosOrderId))
      .limit(1);
    const subscriptionValues = {
      userId,
      planId: plan.id,
      status: seed.status,
      startedAt,
      expiresAt,
      payosOrderId,
      autoRenew: seed.autoRenew,
      createdAt: startedAt,
    };
    const [subscription] = existing
      ? await db
          .update(subscriptions)
          .set(subscriptionValues)
          .where(eq(subscriptions.id, existing.id))
          .returning({ id: subscriptions.id })
      : await db.insert(subscriptions).values(subscriptionValues).returning({ id: subscriptions.id });

    const orderCode = `ADMINPREVIEW-PAY-${String(index + 1).padStart(2, '0')}`;
    const [existingPayment] = await db
      .select({ id: payments.id })
      .from(payments)
      .where(eq(payments.orderCode, orderCode))
      .limit(1);
    const paymentValues = {
      userId,
      planId: plan.id,
      subscriptionId: subscription.id,
      amountVnd: plan.priceVnd,
      orderCode,
      status: seed.status === 'pending' ? 'pending' as const : 'paid' as const,
      rawResponse: { seed: true, source: 'admin-preview' },
      createdAt: startedAt,
      updatedAt: startedAt,
    };
    if (existingPayment) {
      await db.update(payments).set(paymentValues).where(eq(payments.id, existingPayment.id));
    } else {
      await db.insert(payments).values(paymentValues);
    }
  }

  const demoJobIds = [...jobIds.values()];
  for (const jobId of demoJobIds) {
    const [countRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(applications)
      .where(eq(applications.jobId, jobId));
    await db.update(jobs).set({ appliesCount: countRow?.count ?? 0 }).where(eq(jobs.id, jobId));
  }

  logger.info({
    users: USER_SEEDS.length,
    companies: COMPANY_SEEDS.length,
    jobs: JOB_SEEDS.length,
    applications: APPLICATION_STATUSES.length,
    interviews: interviewSeeds.length,
    subscriptions: subscriptionSeeds.length,
    password: PASSWORD,
  }, 'Admin preview seed complete');

  await pool.end();
};

main().catch(async (err) => {
  logger.fatal({ err }, 'Admin preview seed failed');
  await pool.end();
  process.exit(1);
});
