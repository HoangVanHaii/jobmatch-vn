import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';
import { db } from '../config/database';
import { applications, companies, jobs, userProfiles, users } from '../db/schema';
import type {
  AdminApplicationCounts,
  AdminApplicationListQuery,
  AdminApplicationListRow,
  ApplicationStatusValue,
} from '../interface/application';

export const adminApplicationService = {
  list: async (
    query: AdminApplicationListQuery,
  ): Promise<{ data: AdminApplicationListRow[]; total: number; page: number; limit: number }> => {
    const { q, status, page, limit } = query;
    const conditions: SQL[] = [];

    if (status) conditions.push(eq(applications.status, status));
    if (q) {
      const search = `%${q}%`;
      const searchCondition = or(
        ilike(userProfiles.fullName, search),
        ilike(users.email, search),
        ilike(jobs.title, search),
        ilike(companies.name, search),
      );
      if (searchCondition) conditions.push(searchCondition);
    }

    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const [data, countRows] = await Promise.all([
      db
        .select({
          id: applications.id,
          candidateId: applications.candidateId,
          candidateName: userProfiles.fullName,
          candidateEmail: users.email,
          candidateAvatarUrl: userProfiles.avatarUrl,
          isAnonymous: applications.isAnonymous,
          jobId: applications.jobId,
          jobTitle: jobs.title,
          companyId: companies.id,
          companyName: companies.name,
          status: applications.status,
          stage: applications.stage,
          aiMatchScore: applications.aiMatchScore,
          aiMatchReason: sql<'success' | 'quota_exceeded' | 'failed' | null>`${applications.aiMatchReasoning}->>'reason'`,
          cvTitle: sql<string | null>`${applications.cv}->>'title'`,
          cvUrl: sql<string | null>`${applications.cv}->>'url'`,
          appliedAt: applications.appliedAt,
          viewedAt: applications.viewedAt,
          updatedAt: applications.updatedAt,
        })
        .from(applications)
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .innerJoin(companies, eq(jobs.companyId, companies.id))
        .innerJoin(users, eq(applications.candidateId, users.id))
        .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
        .where(where)
        .orderBy(desc(applications.appliedAt))
        .limit(limit)
        .offset((page - 1) * limit),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(applications)
        .innerJoin(jobs, eq(applications.jobId, jobs.id))
        .innerJoin(companies, eq(jobs.companyId, companies.id))
        .innerJoin(users, eq(applications.candidateId, users.id))
        .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
        .where(where),
    ]);

    return {
      data,
      total: countRows[0]?.count ?? 0,
      page,
      limit,
    };
  },

  counts: async (): Promise<AdminApplicationCounts> => {
    const rows = await db
      .select({
        status: applications.status,
        count: sql<number>`count(*)::int`,
      })
      .from(applications)
      .groupBy(applications.status);

    const byStatus: AdminApplicationCounts['byStatus'] = {
      pending: 0,
      viewed: 0,
      screening: 0,
      interview: 0,
      offered: 0,
      hired: 0,
      rejected: 0,
      withdrawn: 0,
    };
    let total = 0;

    for (const row of rows) {
      byStatus[row.status] = row.count;
      total += row.count;
    }

    return { total, byStatus };
  },
};
