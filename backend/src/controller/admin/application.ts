import { Request, Response, NextFunction } from 'express';
import { AppError } from '../../middleware/errorHandler';
import type { AdminApplicationListQuery } from '../../middleware/adminApplication';
import type { UpdateStatusBody } from '../../middleware/application';
import { adminApplicationService } from '../../service/adminApplication.service';
import { applicationService } from '../../service/application.service';
import { adminDashboardController } from './dashboard';

export const adminApplicationController = {
  getCandidateFlowStats: adminDashboardController.getCandidateFlowStats,
  getMonthlyHiringStats: adminDashboardController.getMonthlyHiringStats,

  list: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = req.query as unknown as AdminApplicationListQuery;
      const result = await adminApplicationService.list(query);
      res.json({
        success: true,
        data: result.data,
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: Math.ceil(result.total / result.limit) || 1,
        },
      });
    } catch (err) {
      next(err);
    }
  },

  counts: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await adminApplicationService.counts();
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.userId;
      if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'Unauthorized');
      const data = await applicationService.getById(req.params.id as string, userId, 'admin');
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  updateStatus: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user?.userId;
      if (!userId) throw new AppError(401, 'UNAUTHORIZED', 'Unauthorized');
      const { status, stage } = req.body as UpdateStatusBody;
      const data = await applicationService.updateStatus(
        req.params.id as string,
        userId,
        'admin',
        status,
        stage,
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
};
