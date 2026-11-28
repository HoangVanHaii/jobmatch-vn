import { z } from 'zod';
import { APPLICATION_STATUSES } from './application';

export const adminApplicationListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type AdminApplicationListQuery = z.infer<typeof adminApplicationListQuerySchema>;
