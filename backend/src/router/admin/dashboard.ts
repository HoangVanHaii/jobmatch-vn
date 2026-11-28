import { Router } from 'express';
import { auth } from '../../middleware/auth';
import { adminRateLimiter } from '../../middleware/rateLimit';
import { adminDashboardController } from '../../controller/admin/dashboard';

export const adminDashboardRouter = Router();

adminDashboardRouter.use(auth);
adminDashboardRouter.use(adminRateLimiter);

adminDashboardRouter.get('/header-stats', adminDashboardController.getHeaderStats);
adminDashboardRouter.get('/flow-stats', adminDashboardController.getCandidateFlowStats);
adminDashboardRouter.get('/monthly-hiring', adminDashboardController.getMonthlyHiringStats);
adminDashboardRouter.get('/candidate-list', adminDashboardController.getCandidateList);
