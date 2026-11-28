import { Router } from 'express';
import { auth } from '../../middleware/auth';
import { adminRateLimiter } from '../../middleware/rateLimit';
import { validate } from '../../middleware/validate';
import {
  applicationIdParamSchema,
  updateStatusBodySchema,
} from '../../middleware/application';
import { adminApplicationListQuerySchema } from '../../middleware/adminApplication';
import { adminApplicationController } from '../../controller/admin/application';

export const adminApplicationRouter = Router();

adminApplicationRouter.use(auth);
adminApplicationRouter.use(adminRateLimiter);

// GET /api/v1/admin/applications/flow-stats?from=...&to=...
adminApplicationRouter.get('/flow-stats', adminApplicationController.getCandidateFlowStats);
adminApplicationRouter.get('/monthly-hiring', adminApplicationController.getMonthlyHiringStats);
adminApplicationRouter.get('/', validate(adminApplicationListQuerySchema, 'query'), adminApplicationController.list);
adminApplicationRouter.get('/counts', adminApplicationController.counts);
adminApplicationRouter.get(
  '/:id',
  validate(applicationIdParamSchema, 'params'),
  adminApplicationController.getById,
);
adminApplicationRouter.patch(
  '/:id/status',
  validate(applicationIdParamSchema, 'params'),
  validate(updateStatusBodySchema),
  adminApplicationController.updateStatus,
);
