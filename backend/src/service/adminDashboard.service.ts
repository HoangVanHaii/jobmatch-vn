/**
 * Admin Dashboard Service
 *
 * Cung cấp số liệu thống kê tổng hợp cho Admin Dashboard:
 * 1. getHeaderStats(): 4 KPI cards (users, companies, jobs, pending actions) + tính % tăng trưởng thật từ DB.
 * 2. getCandidateFlowStats(): Quy trình ứng tuyển (Applications, Screening, Interview, Onboarding donut)
 *    dựa trên bảng `applications` và so sánh 2 chu kỳ (hiện tại vs chu kỳ trước).
 */
import { db } from '../config/database';
import { users, userProfiles, companies, jobs, applications } from '../db/schema';
import { eq, and, sql, gte, lte, lt, isNull, ne, desc } from 'drizzle-orm';
import { logger } from '../config/logger';

export interface HeaderKpiResult {
  totalUsers: number;
  activeUsers: number;
  candidateUsers: number;
  employerUsers: number;
  totalUsersGrowth: number;

  totalCompanies: number;
  companiesGrowth: number;

  openJobs: number;
  urgentJobs: number;
  jobsGrowth: number;

  pendingActions: number;
  pendingJobs: number;
  aiFlaggedJobs: number;
  actionsGrowth: number;
}

export interface CandidateFlowResult {
  applications: number;
  interview: number;
  screening: number;
  onboarding: {
    withdrewPct: number;
    onHoldPct: number;
    hiredPct: number;
    declinedPct: number;
  };
  rawCounts: {
    pending: number;
    viewed: number;
    screening: number;
    interview: number;
    offered: number;
    hired: number;
    rejected: number;
    withdrawn: number;
    total: number;
  };
  period: { from: string; to: string };
}

export interface MonthlyHiringBar {
  month: string;
  monthNumber: number;
  val: number;
  hires: number;
  total: number;
  active?: boolean;
}

export interface MonthlyHiringResult {
  year: number;
  summary: {
    totalApplications: number;
    totalHires: number;
    averageHiringRate: number;
    peakMonth: string;
  };
  months: MonthlyHiringBar[];
}

export interface DashboardCandidateItem {
  id: string;
  name: string;
  role: string;
  companyName: string;
  aiMatchScore: number | null;
  status: 'Hired' | 'Rejected' | 'Screening' | 'Pending' | 'Interview' | 'Offered' | 'Withdrawn';
  rawStatus: string;
  date: string;
  appliedAt: string;
  avatarUrl: string | null;
}

function formatVnCandidateDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day} Th${month}, ${year}`;
}

function mapApplicationStatus(raw: string): DashboardCandidateItem['status'] {
  switch (raw.toLowerCase()) {
    case 'hired':
      return 'Hired';
    case 'rejected':
      return 'Rejected';
    case 'screening':
      return 'Screening';
    case 'interview':
      return 'Interview';
    case 'offered':
      return 'Offered';
    case 'withdrawn':
      return 'Withdrawn';
    case 'pending':
    case 'viewed':
    default:
      return 'Pending';
  }
}

function calcGrowth(curr: number, prev: number): { text: string; up: boolean; pct: number } {
  if (prev === 0) {
    if (curr === 0) return { text: '0%', up: true, pct: 0 };
    return { text: '+100%', up: true, pct: 100 };
  }
  const pct = Math.round(((curr - prev) / prev) * 1000) / 10;
  const isUp = pct >= 0;
  return {
    text: `${isUp ? '+' : ''}${pct}%`,
    up: isUp,
    pct,
  };
}

function parseMonthRange(fromStr?: string, toStr?: string) {
  const now = new Date();

  const parseOne = (s: string, isEnd = false): Date => {
    // T1-2026 / T11-2026
    const vnMatch = s.match(/^T(\d{1,2})-(\d{4})$/i);
    if (vnMatch) {
      const month = parseInt(vnMatch[1], 10) - 1;
      const year = parseInt(vnMatch[2], 10);
      return isEnd ? new Date(year, month + 1, 0, 23, 59, 59, 999) : new Date(year, month, 1, 0, 0, 0, 0);
    }
    // 2026-01 / 2026-11
    const ymMatch = s.match(/^(\d{4})-(\d{1,2})$/);
    if (ymMatch) {
      const year = parseInt(ymMatch[1], 10);
      const month = parseInt(ymMatch[2], 10) - 1;
      return isEnd ? new Date(year, month + 1, 0, 23, 59, 59, 999) : new Date(year, month, 1, 0, 0, 0, 0);
    }
    const d = new Date(s);
    if (!isNaN(d.getTime())) return d;
    return new Date();
  };

  let startDate: Date;
  let endDate: Date;

  if (fromStr && toStr) {
    startDate = parseOne(fromStr, false);
    endDate = parseOne(toStr, true);
  } else {
    // Mặc định: Tháng hiện tại
    startDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  }

  return { startDate, endDate };
}

export const adminDashboardService = {
  /**
   * Tính toán dữ liệu 4 Header KPI cards từ DB
   */
  async getHeaderStats(): Promise<HeaderKpiResult> {
    const now = new Date();
    const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    // 1. Users count & growth
    const [userCounts] = await db
      .select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${users.status} = 'active')::int`,
        candidate: sql<number>`count(*) filter (where ${users.role} = 'candidate')::int`,
        employer: sql<number>`count(*) filter (where ${users.role} = 'employer')::int`,
        currMonth: sql<number>`count(*) filter (where ${users.createdAt} >= ${startOfCurrentMonth})::int`,
        prevMonth: sql<number>`count(*) filter (where ${users.createdAt} >= ${startOfLastMonth} and ${users.createdAt} < ${startOfCurrentMonth})::int`,
      })
      .from(users)
      .where(isNull(users.deletedAt));

    const totalUsersGrowth = calcGrowth(userCounts?.currMonth ?? 0, userCounts?.prevMonth ?? 0).pct;

    // 2. Companies count & growth
    const [companyCounts] = await db
      .select({
        total: sql<number>`count(*)::int`,
        currMonth: sql<number>`count(*) filter (where ${companies.createdAt} >= ${startOfCurrentMonth})::int`,
        prevMonth: sql<number>`count(*) filter (where ${companies.createdAt} >= ${startOfLastMonth} and ${companies.createdAt} < ${startOfCurrentMonth})::int`,
      })
      .from(companies)
      .where(ne(companies.status, 'removed'));

    const companiesGrowth = calcGrowth(companyCounts?.currMonth ?? 0, companyCounts?.prevMonth ?? 0).pct;

    // 3. Jobs: live jobs, urgent jobs & growth
    const [jobCounts] = await db
      .select({
        live: sql<number>`count(*) filter (where ${jobs.status} = 'live')::int`,
        urgent: sql<number>`count(*) filter (where ${jobs.status} = 'live' and ${jobs.hiringStatus} = 'urgent')::int`,
        currMonthLive: sql<number>`count(*) filter (where ${jobs.status} = 'live' and ${jobs.createdAt} >= ${startOfCurrentMonth})::int`,
        prevMonthLive: sql<number>`count(*) filter (where ${jobs.status} = 'live' and ${jobs.createdAt} >= ${startOfLastMonth} and ${jobs.createdAt} < ${startOfCurrentMonth})::int`,
        pending: sql<number>`count(*) filter (where ${jobs.status} = 'pending')::int`,
        aiFlagged: sql<number>`count(*) filter (where ${jobs.status} = 'ai_flagged')::int`,
        pendingLast7d: sql<number>`count(*) filter (where ${jobs.status} in ('pending', 'ai_flagged') and ${jobs.createdAt} >= ${sevenDaysAgo})::int`,
        pendingPrev7d: sql<number>`count(*) filter (where ${jobs.status} in ('pending', 'ai_flagged') and ${jobs.createdAt} >= ${fourteenDaysAgo} and ${jobs.createdAt} < ${sevenDaysAgo})::int`,
      })
      .from(jobs);

    const jobsGrowth = calcGrowth(jobCounts?.currMonthLive ?? 0, jobCounts?.prevMonthLive ?? 0).pct;
    const actionsGrowth = calcGrowth(jobCounts?.pendingLast7d ?? 0, jobCounts?.pendingPrev7d ?? 0).pct;

    const pendingJobs = jobCounts?.pending ?? 0;
    const aiFlaggedJobs = jobCounts?.aiFlagged ?? 0;

    return {
      totalUsers: userCounts?.total ?? 0,
      activeUsers: userCounts?.active ?? userCounts?.total ?? 0,
      candidateUsers: userCounts?.candidate ?? 0,
      employerUsers: userCounts?.employer ?? 0,
      totalUsersGrowth,

      totalCompanies: companyCounts?.total ?? 0,
      companiesGrowth,

      openJobs: jobCounts?.live ?? 0,
      urgentJobs: jobCounts?.urgent ?? 0,
      jobsGrowth,

      pendingActions: pendingJobs + aiFlaggedJobs,
      pendingJobs,
      aiFlaggedJobs,
      actionsGrowth,
    };
  },

  /**
   * Tính toán phễu quy trình ứng tuyển từ bảng `applications` trong khoảng thời gian đã chọn
   */
  async getCandidateFlowStats(fromStr?: string, toStr?: string): Promise<CandidateFlowResult> {
    const { startDate, endDate } = parseMonthRange(fromStr, toStr);

    const rows = await db
      .select({
        status: applications.status,
        count: sql<number>`count(*)::int`,
      })
      .from(applications)
      .where(and(gte(applications.appliedAt, startDate), lte(applications.appliedAt, endDate)))
      .groupBy(applications.status);

    const counts: Record<string, number> = {
      pending: 0,
      viewed: 0,
      screening: 0,
      interview: 0,
      offered: 0,
      hired: 0,
      rejected: 0,
      withdrawn: 0,
    };

    for (const r of rows) {
      if (r.status && counts[r.status] !== undefined) {
        counts[r.status] = r.count;
      }
    }

    const total = Object.values(counts).reduce((a, b) => a + b, 0);

    const appCount = total;
    const interviewCount = counts.interview;
    const screeningCount = counts.screening;

    const withdrew = counts.withdrawn;
    const onHold =
      counts.pending +
      counts.viewed +
      counts.screening +
      counts.interview +
      counts.offered;
    const hired = counts.hired;
    const declined = counts.rejected;
    const outcomeTotal = total;

    let withdrewPct = 0;
    let onHoldPct = 0;
    let hiredPct = 0;
    let declinedPct = 0;

    if (outcomeTotal > 0) {
      withdrewPct = Math.round((withdrew / outcomeTotal) * 100);
      onHoldPct = Math.round((onHold / outcomeTotal) * 100);
      hiredPct = Math.round((hired / outcomeTotal) * 100);
      declinedPct = Math.max(0, 100 - (withdrewPct + onHoldPct + hiredPct));
    }

    return {
      applications: appCount,
      interview: interviewCount,
      screening: screeningCount,
      onboarding: {
        withdrewPct,
        onHoldPct,
        hiredPct,
        declinedPct,
      },
      rawCounts: {
        pending: counts.pending,
        viewed: counts.viewed,
        screening: counts.screening,
        interview: counts.interview,
        offered: counts.offered,
        hired: counts.hired,
        rejected: counts.rejected,
        withdrawn: counts.withdrawn,
        total,
      },
      period: {
        from: startDate.toISOString(),
        to: endDate.toISOString(),
      },
    };
  },

  /**
   * 3. getMonthlyHiringStats(targetYear)
   * Thống kê tỷ lệ tuyển dụng và số lượt apply qua 12 tháng của 1 năm (mặc định năm hiện tại).
   */
  async getMonthlyHiringStats(targetYear?: number): Promise<MonthlyHiringResult> {
    const currentYear = new Date().getFullYear();
    const year = targetYear && Number.isInteger(targetYear) && targetYear >= 2000 && targetYear <= 2100
      ? targetYear
      : currentYear;

    const startDate = new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999));

    // Truy vấn bảng applications gom nhóm theo 12 tháng
    const rows = await db
      .select({
        month: sql<number>`EXTRACT(MONTH FROM ${applications.appliedAt})::int`,
        total: sql<number>`COUNT(*)::int`,
        hired: sql<number>`COUNT(*) FILTER (WHERE ${applications.status} = 'hired')::int`,
      })
      .from(applications)
      .where(
        and(
          gte(applications.appliedAt, startDate),
          lte(applications.appliedAt, endDate)
        )
      )
      .groupBy(sql`1`)
      .orderBy(sql`1`);

    const monthDataMap = new Map<number, { total: number; hired: number }>();
    for (const r of rows) {
      monthDataMap.set(r.month, { total: r.total, hired: r.hired });
    }

    const currentMonthNumber = new Date().getMonth() + 1; // 1..12
    let totalYearApplications = 0;
    let totalYearHires = 0;
    let maxHires = -1;
    let peakMonthName = 'T1';

    const months: MonthlyHiringBar[] = [];

    for (let m = 1; m <= 12; m++) {
      const data = monthDataMap.get(m) || { total: 0, hired: 0 };
      totalYearApplications += data.total;
      totalYearHires += data.hired;

      if (data.hired > maxHires) {
        maxHires = data.hired;
        peakMonthName = `T${m}`;
      }

      const val = data.total > 0 ? Number(((data.hired / data.total) * 100).toFixed(1)) : 0;
      const isCurrentMonth = (year === currentYear && m === currentMonthNumber);

      months.push({
        month: `T${m}`,
        monthNumber: m,
        val,
        hires: data.hired,
        total: data.total,
        active: isCurrentMonth,
      });
    }

    // Nếu không có tháng hiện tại active (ví dụ xem năm cũ), gán tháng có lượt tuyển cao nhất làm active
    if (!months.some(m => m.active) && maxHires > 0) {
      const peak = months.find(m => m.month === peakMonthName);
      if (peak) peak.active = true;
    }

    const averageHiringRate = totalYearApplications > 0
      ? Number(((totalYearHires / totalYearApplications) * 100).toFixed(1))
      : 0;

    return {
      year,
      summary: {
        totalApplications: totalYearApplications,
        totalHires: totalYearHires,
        averageHiringRate,
        peakMonth: peakMonthName,
      },
      months,
    };
  },

  /**
   * Lấy danh sách ứng viên theo chu kỳ (Mới nhất, 7 ngày qua, 30 ngày qua, Tháng này, Tháng trước...)
   */
  getCandidateList: async (
    periodOrWeek?: string,
    limit = 10
  ): Promise<DashboardCandidateItem[]> => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-indexed

    let startDate: Date | undefined;
    let endDate: Date | undefined;
    const filter = (periodOrWeek || '').trim().toLowerCase();

    if (filter === '7 ngày qua' || filter === '7_days' || filter === '7 ngày' || filter === '7d') {
      startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      endDate = new Date();
    } else if (filter === '30 ngày qua' || filter === '30_days' || filter === '30 ngày' || filter === '30d') {
      startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      endDate = new Date();
    } else if (filter === 'tháng này' || filter === 'this_month') {
      startDate = new Date(Date.UTC(currentYear, currentMonth, 1, 0, 0, 0, 0));
      const lastDay = new Date(Date.UTC(currentYear, currentMonth + 1, 0)).getUTCDate();
      endDate = new Date(Date.UTC(currentYear, currentMonth, lastDay, 23, 59, 59, 999));
    } else if (filter === 'tháng trước' || filter === 'last_month') {
      startDate = new Date(Date.UTC(currentYear, currentMonth - 1, 1, 0, 0, 0, 0));
      const lastDay = new Date(Date.UTC(currentYear, currentMonth, 0)).getUTCDate();
      endDate = new Date(Date.UTC(currentYear, currentMonth - 1, lastDay, 23, 59, 59, 999));
    } else if (filter === 'tuần 1' || filter === 'tuan 1' || filter === '1') {
      startDate = new Date(Date.UTC(currentYear, currentMonth, 1, 0, 0, 0, 0));
      endDate = new Date(Date.UTC(currentYear, currentMonth, 7, 23, 59, 59, 999));
    } else if (filter === 'tuần 2' || filter === 'tuan 2' || filter === '2') {
      startDate = new Date(Date.UTC(currentYear, currentMonth, 8, 0, 0, 0, 0));
      endDate = new Date(Date.UTC(currentYear, currentMonth, 14, 23, 59, 59, 999));
    } else if (filter === 'tuần 3' || filter === 'tuan 3' || filter === '3') {
      startDate = new Date(Date.UTC(currentYear, currentMonth, 15, 0, 0, 0, 0));
      endDate = new Date(Date.UTC(currentYear, currentMonth, 21, 23, 59, 59, 999));
    } else if (filter === 'tuần 4' || filter === 'tuan 4' || filter === '4') {
      const lastDay = new Date(Date.UTC(currentYear, currentMonth + 1, 0)).getUTCDate();
      startDate = new Date(Date.UTC(currentYear, currentMonth, 22, 0, 0, 0, 0));
      endDate = new Date(Date.UTC(currentYear, currentMonth, lastDay, 23, 59, 59, 999));
    } else if (filter === 'mới nhất' || filter === 'moi nhat' || filter === 'all' || filter === 'tất cả' || filter === 'tất cả tuần' || !filter) {
      // Mới nhất: Lấy top mới nhất toàn hệ thống (không giới hạn mốc ngày)
      startDate = undefined;
      endDate = undefined;
    }

    const safeLimit = Math.min(Math.max(1, limit), 50);

    const conditions = [];
    if (startDate && endDate) {
      conditions.push(gte(applications.appliedAt, startDate));
      conditions.push(lte(applications.appliedAt, endDate));
    }

    let rows = await db
      .select({
        id: applications.id,
        status: applications.status,
        appliedAt: applications.appliedAt,
        aiMatchScore: applications.aiMatchScore,
        candidateEmail: users.email,
        candidateName: userProfiles.fullName,
        avatarUrl: userProfiles.avatarUrl,
        jobTitle: jobs.title,
        companyName: companies.name,
      })
      .from(applications)
      .leftJoin(users, eq(applications.candidateId, users.id))
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .leftJoin(jobs, eq(applications.jobId, jobs.id))
      .leftJoin(companies, eq(jobs.companyId, companies.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(applications.appliedAt))
      .limit(safeLimit);

    // Fallback: nếu xem "Mới nhất" hoặc không lọc mà chưa có data,
    // nạp các đơn mới nhất toàn hệ thống để không bị trống dashboard
    if (rows.length === 0 && (!filter || filter === 'mới nhất' || filter === 'moi nhat' || filter === 'all' || filter === 'tất cả tuần')) {
      rows = await db
        .select({
          id: applications.id,
          status: applications.status,
          appliedAt: applications.appliedAt,
          aiMatchScore: applications.aiMatchScore,
          candidateEmail: users.email,
          candidateName: userProfiles.fullName,
          avatarUrl: userProfiles.avatarUrl,
          jobTitle: jobs.title,
          companyName: companies.name,
        })
        .from(applications)
        .leftJoin(users, eq(applications.candidateId, users.id))
        .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
        .leftJoin(jobs, eq(applications.jobId, jobs.id))
        .leftJoin(companies, eq(jobs.companyId, companies.id))
        .orderBy(desc(applications.appliedAt))
        .limit(safeLimit);
    }

    return rows.map((r) => {
      const appliedDate = new Date(r.appliedAt);
      const name = r.candidateName || (r.candidateEmail ? r.candidateEmail.split('@')[0] : 'Ứng viên');
      const role = r.jobTitle || 'Chưa xác định';
      const companyName = r.companyName || 'Công ty ẩn';
      const rawStatus = r.status || 'pending';
      const aiMatchScore = r.aiMatchScore ? Math.round(Number(r.aiMatchScore)) : null;

      return {
        id: r.id,
        name,
        role,
        companyName,
        aiMatchScore,
        status: mapApplicationStatus(rawStatus),
        rawStatus,
        date: formatVnCandidateDate(appliedDate),
        appliedAt: appliedDate.toISOString(),
        avatarUrl: r.avatarUrl || null,
      };
    });
  },
};
