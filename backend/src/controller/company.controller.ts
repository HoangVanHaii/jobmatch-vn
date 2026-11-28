/**
 * Company controller — nhận request (đã validate ở middleware) -> gọi service -> trả response.
 * Mỗi hàm tự viết logic (không gộp helper chung) cho dễ đọc.
 * Pattern: try/catch + next(err); response { success, data }.
 */
import { Request, Response, NextFunction } from 'express';
import { companyService } from '../service/company.service';
import { companyMemberService } from '../service/companyMember.service';
import { AppError } from '../middleware/errorHandler';
import type {
  CreateCompanyInput,
  UpdateCompanyInput,
  UpdateCompanyStatusInput,
  ListCompaniesQuery,
} from '../interface/company';

export const companyController = {
  /** GET /companies — danh sách + phân trang + filter */
  list: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await companyService.list(req.query as unknown as ListCompaniesQuery, req.user?.role);
      res.json({ success: true, data: result });
    } catch (err) {
      console.error('[list] error:', { query: req.query, err });
      next(err);
    }
  },

  /** GET /companies/admin-summary — status counts and filter facets for admins. */
  adminSummary: async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const result = await companyService.getAdminSummary();
      res.json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  },

  /**
   * GET /companies/:id — chi tiết theo id.
   * Query tùy chọn `includeJobs=false` → service bỏ qua query jobs live
   * (cho trang chỉ cần profile). Mặc định/không truyền → trả kèm jobs như cũ.
   */
  getById: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params.id as string;
      // Query trùng lặp (?includeJobs=false&includeJobs=false) → Express trả
      // array; lấy giá trị cuối, không gọi toLowerCase trên array (tránh 500).
      const raw = req.query.includeJobs;
      const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;
      // Chỉ tắt jobs khi giá trị là 'false' (case-insensitive, trim khoảng trắng).
      // Mọi giá trị khác/thiếu → true = hành vi mặc định cũ.
      const includeJobs =
        typeof value !== 'string' || value.trim().toLowerCase() !== 'false';
      const company = await companyService.getById(id, { includeJobs });

      // Không tìm thấy → 404
      if (!company) throw new AppError(404, 'COMPANY_NOT_FOUND', 'Company not found');

      // Company banned/removed chỉ admin xem được; người thường thấy → trả 404 (giấu trạng thái)
      if (company.status !== 'active' && req.user?.role !== 'admin') {
        throw new AppError(404, 'COMPANY_NOT_FOUND', 'Company not found');
      }

      res.json({
          success: true,
          data: company
      });
    } catch (err) {
      console.error('[getById] error:', { id: req.params.id, err });
      next(err);
    }
  },

  /** GET /companies/by-slug/:slug — chi tiết theo slug */
  getBySlug: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const slug = req.params.slug as string;
      const company = await companyService.getBySlug(slug);

      if (!company) throw new AppError(404, 'COMPANY_NOT_FOUND', 'Company not found');
      if (company.status !== 'active' && req.user?.role !== 'admin') {
        throw new AppError(404, 'COMPANY_NOT_FOUND', 'Company not found');
      }

      res.json({
        success: true,
        data: company
      });
    } catch (err) {
      console.error('[getBySlug] error:', { slug: req.params.slug, err });
      next(err);
    }
  },

  /**
   * GET /companies/me — company của user hiện tại (qua companyMembers).
   *
   * Trả `null` (KHÔNG 404) khi user chưa thuộc company nào — để FE phân biệt
   * "chưa có" (cần tạo) với lỗi thực sự (sẽ là non-2xx).
   *
   * Chỉ trả field cần cho UI header / company picker (id, name, logoUrl) —
   * tránh trả full company info gây lộ data không liên quan.
   */
  getMyCompany: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const membership = await companyMemberService.findMembershipByUserId(userId);
      if (!membership) {
        res.json({ success: true, data: null });
        return;
      }
      // Response chỉ trả { id, name, logoUrl, role } → query jobs là dư thừa,
      // bỏ qua (tương đương includeJobs=false).
      const company = await companyService.getById(membership.companyId, {
        includeJobs: false,
      });
      if (!company) {
        // Edge case: membership tồn tại nhưng company đã bị xoá → coi như chưa có.
        res.json({ success: true, data: null });
        return;
      }
      res.json({
        success: true,
        data: {
          id: company.id,
          name: company.name,
          logoUrl: company.logoUrl,
          role: membership.role,
        },
      });
    } catch (err) {
      console.error('[getMyCompany] error:', { userId: req.user?.userId, err });
      next(err);
    }
  },

  /**
   * GET /companies/me/invites — danh sách lời mời đang chờ (status='invited')
   * của user hiện tại. Dùng để render invite cards khi user vào
   * `/employer/company` mà chưa thuộc công ty nào.
   *
   * Trả [] khi không có invite (không phải lỗi). Endpoint chỉ query invite
   * của chính user đang request (userId từ req.user), không nhận query param.
   */
  getMyInvites: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.userId;
      const invites = await companyMemberService.getPendingInvitesForUser(userId);
      res.json({ success: true, data: invites });
    } catch (err) {
      console.error('[getMyInvites] error:', { userId: req.user?.userId, err });
      next(err);
    }
  },

  /** POST /companies — tạo công ty (createdBy lấy từ token user đăng nhập) */
  create: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const company = await companyService.create(
        req.body as CreateCompanyInput,
        req.user!.userId, // auth middleware đã đảm bảo có user
      );
      res.status(201).json({
        success: true,
        data: company
      });
    } catch (err) {
      console.error('[create] error:', { body: req.body, userId: req.user?.userId, err });
      next(err);
    }
  },

  /** PATCH /companies/:id — cập nhật thông tin (slug giữ nguyên) */
  update: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params.id as string;
      const company = await companyService.update(id, req.body as UpdateCompanyInput);

      if (!company) throw new AppError(404, 'COMPANY_NOT_FOUND', 'Company not found');

      res.json({
        success: true,
        data: company
      });
    } catch (err) {
      console.error('[update] error:', { id: req.params.id, body: req.body, err });
      next(err);
    }
  },

  /** PATCH /companies/:id/status — admin đổi lifecycle (active/banned/removed) */
  updateStatus: async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const id = req.params.id as string;
      const { status } = req.body as UpdateCompanyStatusInput;
      const company = await companyService.updateStatus(id, status);

      if (!company) throw new AppError(404, 'COMPANY_NOT_FOUND', 'Company not found');

      res.json({
        success: true,
        data: company
      });
    } catch (err) {
      console.error('[updateStatus] error:', { id: req.params.id, body: req.body, err });
      next(err);
    }
  },
};
