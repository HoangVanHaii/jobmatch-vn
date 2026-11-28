import { Worker } from 'bullmq';
import { redis } from '../config/redis';
import { logger } from '../config/logger';
import { db } from '../config/database';
import { applications, jobs, users as usersSchema, userProfiles } from '../db/schema';
import { eq } from 'drizzle-orm';
import {
  CV_MATCH_SYSTEM_PROMPT,
  buildCvMatchUserPrompt,
} from '../prompts/chatbot/cvMatch';
import { invokeCvMatch } from '../lib/llm/cvMatch';
import { isRateLimited, waitForRateLimit } from '../lib/llm/errors';
import { usageLogService } from '../service/usageLog.service';
import { n8nService } from '../service/n8n.service';
import { notificationGateway } from '../socket/notificationGateway';
import { notifyCandidateOfMatchResult } from '../service/application.service';

const QUEUE_NAME = 'cvMatch';
const AI_CV_MATCH_FEATURE = 'ai_cv_match';

/**
 * Ngưỡng điểm tối đa để auto-reject application (CV scan < threshold →
 * backend set status='rejected' + trigger n8n `auto_reject` để gửi email).
 *
 * Match với docs/n8nAndAI.md §4.2: "< 50 → đánh dấu rejected, n8n gửi email".
 */
const AUTO_REJECT_THRESHOLD = 50;

/**
 * Hoàn 1 lượt `ai_cv_match` khi job early-exit TRƯỚC khi LLM chạy (lượt đã
 * được service reserve trước khi enqueue — job không chạy thì không được tiêu).
 *
 * `candidateId` lấy từ job payload — job cũ pre-deploy (payload thiếu field)
 * sẽ warn + skip refund (an toàn, chỉ lệch ±1 lượt).
 */
const refundMatchQuota = async (
  candidateId: string | undefined,
  why: string,
): Promise<void> => {
  if (!candidateId) {
    logger.warn(
      { why },
      'cvMatch worker: refund skipped — payload thiếu candidateId (job cũ pre-deploy)',
    );
    return;
  }
  await usageLogService.decrementCount(candidateId, AI_CV_MATCH_FEATURE);
};

export const cvMatchWorker = new Worker(
  QUEUE_NAME,
  async (job) => {
    // Job name phải khớp với queue.add('cv-match', ...) ở application.service.
    if (job.name !== 'cv-match') return;

    const { applicationId, jobId, candidateId } = job.data as {
      applicationId: string;
      jobId: string;
      // `candidateId` từ payload (enqueue site thêm từ refactor
      // reserve-tại-service) — dùng cho refund early-exit. Job cũ
      // pre-deploy thiếu field → refund tự skip (warn).
      candidateId?: string;
    };

    const [app] = await db
      .select({
        id: applications.id,
        candidateId: applications.candidateId,
        cv: applications.cv,
        // JOIN sang users/userProfiles để lấy email + name dùng cho n8n auto_reject
        // webhook payload (applications không có candidateEmail/name trực tiếp).
        candidateEmail: usersSchema.email,
        candidateName: userProfiles.fullName,
      })
      .from(applications)
      .leftJoin(usersSchema, eq(usersSchema.id, applications.candidateId))
      .leftJoin(userProfiles, eq(userProfiles.userId, applications.candidateId))
      .where(eq(applications.id, applicationId))
      .limit(1);

    // Early-exit trước LLM → hoàn lượt đã reserve ở service.
    if (!app) {
      logger.warn({ applicationId, bullJobId: job.id }, 'cvMatch worker: application không tồn tại, skip');
      await refundMatchQuota(candidateId, 'application deleted after enqueue');
      return;
    }

    const [dbJob] = await db
      .select({
        id: jobs.id,
        title: jobs.title,
        requiredSkills: jobs.requiredSkills,
        niceToHaveSkills: jobs.niceToHaveSkills,
        requirements: jobs.requirements,
        experienceYearsMin: jobs.experienceYearsMin,
        jobLevel: jobs.jobLevel,
        jobType: jobs.jobType,
        industry: jobs.industry,
        // Employer nhận event 'application:scored' khi điểm chấm xong.
        postedBy: jobs.postedBy,
        assignedTo: jobs.assignedTo,
      })
      .from(jobs)
      .where(eq(jobs.id, jobId))
      .limit(1);

    if (!dbJob) {
      logger.warn({ jobId, applicationId, bullJobId: job.id }, 'cvMatch worker: job không tồn tại, skip');
      await refundMatchQuota(app.candidateId, 'job deleted after enqueue');
      return;
    }

    // Nếu CV không có (candidate apply không kèm CV) → skip matching, không có gì để chấm.
    if (!app.cv?.parsedData) {
      logger.info({ applicationId, bullJobId: job.id }, 'cvMatch worker: application không có CV snapshot, skip');
      await refundMatchQuota(app.candidateId, 'application has no CV snapshot parsedData');
      return;
    }

    // -----------------------------------------------------------------------
    // 2. QUOTA: đã được service reserve (reserveQuota / createOrIncrementUsage
    //    khi apply) TRƯỚC khi enqueue — worker KHÔNG reserve/check nữa.
    //    Refund early-exit phía trên; lỗi LLM → catch cuối vẫn decrement.
    // -----------------------------------------------------------------------

    // -----------------------------------------------------------------------
    // 3. Gọi LLM
    // -----------------------------------------------------------------------
    try {
      const result = await invokeCvMatch(
        CV_MATCH_SYSTEM_PROMPT,
        buildCvMatchUserPrompt({
          cvTitle: app.cv.title ?? '(không đặt tên)',
          cvParsedData: app.cv.parsedData,
          jobTitle: dbJob.title,
          jobRequiredSkills: dbJob.requiredSkills ?? [],
          jobNiceToHaveSkills: dbJob.niceToHaveSkills ?? [],
          jobRequirements: dbJob.requirements,
          jobExperienceYearsMin: dbJob.experienceYearsMin,
          jobLevel: dbJob.jobLevel,
          jobType: dbJob.jobType,
          jobIndustry: dbJob.industry,
        }),
      );

      const tokenUsed = result.usage.totalTokens ?? 0;

      // ---------------------------------------------------------------------
      // 4. Update applications: matchPercent + reasoning jsonb
      // ---------------------------------------------------------------------
      // Tách matchPercent ra numeric (dễ sort/filter) — 5 field còn lại vào jsonb.
      // Drizzle numeric column yêu cầu string (pg driver không nhận number trực tiếp
      // cho high-precision numeric). Match percent từ LLM có 1-2 chữ số thập phân.
      await db
        .update(applications)
        .set({
          aiMatchScore: String(result.data.matchPercent),
          aiMatchReasoning: {
            // Persist reason='success' để list query extract `->>'reason'` thấy
            // 'success' thay vì NULL → FE biết row đã match xong (kèm score).
            reason: 'success',
            strengths: result.data.strengths,
            concerns: result.data.concerns ?? [],
            matchedSkills: result.data.matchedSkills ?? [],
            missingSkills: result.data.missingSkills ?? [],
            rationale: result.data.rationale,
            // Per-criterion breakdown — render "Your Scope" bars trên FE.
            // Optional vì LLM có thể skip nếu data thiếu → FE render 0%.
            experienceScore: result.data.experienceScore,
            industryScore: result.data.industryScore,
            skillsScore: result.data.skillsScore,
          },
          updatedAt: new Date(),
        })
        .where(eq(applications.id, applicationId));

      // Track token cost.
      if (tokenUsed > 0) {
        await usageLogService.insertOrIncrementToken(
          app.candidateId,
          AI_CV_MATCH_FEATURE,
          tokenUsed,
        );
      }

      logger.info(
        {
          applicationId,
          jobId,
          matchPercent: result.data.matchPercent,
          matchedSkills: result.data.matchedSkills.length,
          missingSkills: result.data.missingSkills.length,
          tokens: tokenUsed,
        },
        'cvMatch worker: chấm điểm xong',
      );

      // ---------------------------------------------------------------------
      // 4b. Auto-reject: score < threshold → set status + trigger n8n email
      //
      // Backend là source of truth: update DB trước, n8n fail thì HR vẫn biết
      // status=rejected (không rollback). n8n trigger fire-and-forget để
      // không block BullMQ job; n8n down/retry không làm fail CV scan.
      //
      // Payload tối thiểu cho n8n render email (xem docs §7.1).
      // ---------------------------------------------------------------------
      if (result.data.matchPercent < AUTO_REJECT_THRESHOLD) {
        await db
          .update(applications)
          .set({
            status: 'rejected',
            stage: 'rejected',
            updatedAt: new Date(),
          })
          .where(eq(applications.id, applicationId));

        logger.info(
          { applicationId, matchPercent: result.data.matchPercent },
          'cvMatch worker: auto-reject — trigger n8n',
        );

        n8nService
          .trigger('auto_reject', {
            applicationId,
            type: 'cv_match',
            jobTitle: dbJob.title,
            candidateEmail: app.candidateEmail,
            candidateName: app.candidateName,
            reason: result.data.rationale,
            score: result.data.matchPercent,
          })
          .catch((err) =>
            logger.error(
              { err, applicationId },
              'cvMatch worker: n8n auto_reject trigger failed (status đã là rejected, HR có thể resend tay)',
            ),
          );
      }

      // ---------------------------------------------------------------------
      // 5. Realtime push tới candidate — notification (DB + bell) + socket
      // ---------------------------------------------------------------------
      await notifyCandidateOfMatchResult({
        candidateId: app.candidateId,
        applicationId,
        jobId,
        jobTitle: dbJob.title,
        reason: 'success',
        matchPercent: result.data.matchPercent,
        rationale: result.data.rationale,
      });

      notificationGateway.emitToUser(app.candidateId, 'application:match-ready', {
        applicationId,
        jobId,
        reason: 'success',
        matchPercent: result.data.matchPercent,
        rationale: result.data.rationale,
      });

      // Employer-side: list ứng tuyển đang hiển thị score=0 lúc queue chưa
      // xong — bắn event riêng để FE employer cập nhật điểm tức thời.
      if (dbJob.assignedTo || dbJob.postedBy) {
        notificationGateway.emitToUser(dbJob.assignedTo ? dbJob.assignedTo : dbJob.postedBy, 'application:scored', {
          applicationId,
          jobId,
          matchPercent: result.data.matchPercent,
          reason: 'success',
        });
      }

      return result.data;
    } catch (err) {
      // 429: chờ + throw để BullMQ retry (queue config đã set attempts:3).
      if (isRateLimited(err)) {
        logger.warn(
          { applicationId, attempt: job.attemptsMade + 1 },
          'cvMatch worker: 429 rate limit, waiting',
        );
        await waitForRateLimit();
        logger.warn({ applicationId }, 'cvMatch worker: rate limit wait done — rethrowing for retry');
        throw err;
      }

      // Lỗi khác (network, parse, invalid shape):
      const attempt = job.attemptsMade + 1;
      const maxAttempts = job.opts.attempts ?? 3;
      const isLastAttempt = attempt >= maxAttempts;

      logger.error(
        { applicationId, attempt, maxAttempts, isLastAttempt, err },
        'cvMatch worker: attempt failed',
      );

      // Chỉ rollback quota ở attempt cuối (đã hết retry). Attempt trước giữ quota
      // để attempt sau không bị double-reserve.
      if (isLastAttempt) {
        await usageLogService.decrementCount(app.candidateId, AI_CV_MATCH_FEATURE);

        // Persist reason='failed' vào DB để FE hiển thị badge terminal thay
        // vì spinner vô hạn sau khi reload. Mirror pattern của quota path.
        await db
          .update(applications)
          .set({
            aiMatchReasoning: { reason: 'failed' },
            updatedAt: new Date(),
          })
          .where(eq(applications.id, applicationId));

        // Notify candidate về lỗi (chỉ ở attempt cuối, retry đầu không notify
        // để tránh báo 2 lần nếu attempt sau thành công).
        await notifyCandidateOfMatchResult({
          candidateId: app.candidateId,
          applicationId,
          jobId,
          jobTitle: dbJob.title,
          reason: 'failed',
          matchPercent: null,
          rationale: null,
        });

        // Realtime push để FE patch row ngay (không cần đợi refetch).
        notificationGateway.emitToUser(app.candidateId, 'application:match-ready', {
          applicationId,
          jobId,
          reason: 'failed',
          matchPercent: null,
          rationale: null,
        });
      }

      throw err; // BullMQ sẽ retry hoặc mark failed nếu đã hết attempts.
    }
  },
  { connection: redis, concurrency: 2 },  // LLM calls expensive → low concurrency
);

cvMatchWorker.on('failed', (job, err) => {
  logger.error(
    { applicationId: (job?.data as { applicationId?: string })?.applicationId, err },
    'cvMatch worker: job failed (final)',
  );
});

cvMatchWorker.on('completed', (job) => {
  logger.info(
    { applicationId: (job.data as { applicationId: string }).applicationId },
    'cvMatch worker: job completed',
  );
});
