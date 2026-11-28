import { Request, Response, NextFunction } from 'express';
import { adminDashboardService } from '../../service/adminDashboard.service';

export const adminDashboardController = {
  getHeaderStats: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await adminDashboardService.getHeaderStats();
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getCandidateFlowStats: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const from = req.query.from as string | undefined;
      const to = req.query.to as string | undefined;
      const data = await adminDashboardService.getCandidateFlowStats(from, to);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getMonthlyHiringStats: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const year = req.query.year ? parseInt(String(req.query.year), 10) : undefined;
      const data = await adminDashboardService.getMonthlyHiringStats(year);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },

  getCandidateList: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const period = (req.query.period || req.query.week) as string | undefined;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 10;
      const data = await adminDashboardService.getCandidateList(period, limit);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
};
