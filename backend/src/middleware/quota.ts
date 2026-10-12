/**
 * Quota middleware — check user plan + remaining quota
 *
 * Ngữ nghĩa quota thống nhất toàn hệ thống (FE: constants/planQuotas.ts,
 * admin PlansView, candidate PricingComponent, usage API plan.service):
 *   - key thiếu trong plan.features hoặc = 0 → không hỗ trợ (BLOCK request)
 *   - giá trị == -1                          → không giới hạn (allow)
 *   - số cụ thể                              → đếm usage trong sub period, chặn khi vượt
 * Khi hiện thực TODO bên dưới, BẮT BUỘC theo đúng ngữ nghĩa trên.
 */
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { logger } from '../config/logger';

type QuotaKey = 'cv_create' | 'job_apply' | 'ai_chat' | 'ai_cv_parse' | 'ai_cv_score' | 'cover_letter' | 'jd_generate';

export const checkQuota = (key: QuotaKey) =>
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) return next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));

    try {
      // TODO: query DB for user's active subscription + plan.features
      // For now, allow all
      next();
    } catch (err) {
      logger.error({ err, key }, 'Quota check failed');
      next(err);
    }
  };