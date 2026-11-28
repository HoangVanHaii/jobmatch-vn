# Đặc tả Kỹ thuật: Chức năng Kháng cáo Tin Tuyển Dụng Bị AI Gắn Cờ (`Job Appeal`)

> Tài liệu thiết kế triển khai cho chức năng Employer kháng cáo tin tuyển dụng bị AI moderation gắn cờ (`status = 'ai_flagged'`) để Admin xem xét và duyệt thủ công.

---

## 1. Bối cảnh & Mục tiêu

- **Hiện trạng**: Khi worker `jobModeration.worker.ts` quét và phát hiện vấn đề, tin tuyển dụng chuyển sang `jobs.status = 'ai_flagged'` và bị ẩn khỏi ứng viên. Employer hiện chỉ có 1 lựa chọn là sửa tin rồi bấm **"Gửi duyệt lại AI"** (bị trừ thêm lượt `job_post` và có thể tiếp tục bị AI gắn cờ nhầm).
- **Mục tiêu**:
  1. Cho phép Employer có quyền quản lý tin gửi **kháng cáo** kèm lý do giải trình lên Admin mà **không tốn lượt AI scan**.
  2. **Giữ nguyên `jobs.status = 'ai_flagged'`** trong thời gian chờ Admin xử lý (không chuyển sang `pending` để tránh lẫn với luồng chờ duyệt thông thường).
  3. Lưu đầy đủ lịch sử các lần kháng cáo vào bảng riêng **`job_appeals`** (người gửi, lý do, trạng thái, người duyệt, ghi chú phản hồi, thời gian).
  4. Cho phép Admin xem danh sách kháng cáo, đối chiếu nội dung tin + các cờ AI đang gắn, và **Chấp nhận** (đưa tin lên `live`) hoặc **Từ chối** (giữ tin ở `ai_flagged`, kèm ghi chú).

---

## 2. Thiết kế Database (PostgreSQL + Drizzle ORM)

### 2.1. Enum mới (`backend/src/db/schema/enums.ts`)
```ts
export const jobAppealStatusEnum = pgEnum('job_appeal_status', [
  'pending',
  'approved',
  'rejected',
]);
```

### 2.2. Bảng mới `job_appeals` (`backend/src/db/schema/jobAppeals.ts`)

| Cột | Kiểu dữ liệu | Ràng buộc | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | PK, `defaultRandom()` | ID đơn kháng cáo |
| `job_id` | `uuid` | NOT NULL, FK → `jobs.id` (`onDelete: 'cascade'`) | Tin tuyển dụng bị gắn cờ |
| `scan_id` | `uuid` | NULLABLE, FK → `job_ai_scans.id` (`onDelete: 'set null'`) | Lần quét AI tương ứng lúc kháng cáo |
| `appealed_by` | `uuid` | NOT NULL, FK → `users.id` | User gửi kháng cáo |
| `reason` | `text` | NOT NULL | Lý do giải trình của Employer |
| `status` | `job_appeal_status` | NOT NULL, default `'pending'` | Trạng thái (`pending` \| `approved` \| `rejected`) |
| `admin_note` | `text` | NULLABLE | Ghi chú/lý do duyệt hoặc từ chối từ Admin |
| `reviewed_by` | `uuid` | NULLABLE, FK → `users.id` | Admin xử lý đơn kháng cáo |
| `reviewed_at` | `timestamp(tz)` | NULLABLE | Thời điểm Admin xử lý |
| `created_at` | `timestamp(tz)` | NOT NULL, `defaultNow()` | Thời điểm gửi kháng cáo |
| `updated_at` | `timestamp(tz)` | NOT NULL, `defaultNow()` | Thời điểm cập nhật cuối |

### 2.3. Indexes & Ràng buộc toàn vẹn
1. **Index tra cứu theo job**: `idx_job_appeals_job_created ON job_appeals (job_id, created_at DESC)` — lấy danh sách/lịch sử kháng cáo của 1 job.
2. **Index tra cứu cho Admin**: `idx_job_appeals_status_created ON job_appeals (status, created_at DESC)` — lọc đơn `pending` và đếm badge nhanh.
3. **Partial Unique Index (khuyến nghị)**:
   ```sql
   CREATE UNIQUE INDEX uq_job_appeals_one_pending_per_job
   ON job_appeals (job_id)
   WHERE status = 'pending';
   ```
   Đảm bảo ở cấp DB không bao giờ có 2 đơn kháng cáo `pending` cùng lúc cho 1 tin tuyển dụng (chống double-click / race condition).

*(Nhớ export bảng mới trong `backend/src/db/schema/index.ts` và tạo file migration SQL qua `drizzle-kit` / `npm run db:migrate`.)*

---

## 3. Quy tắc Nghiệp vụ & Phân quyền

### 3.1. Ai được gửi kháng cáo?
Đồng bộ 100% với rule `assertCanManageJob` hiện tại của `job.service.ts`:
- `admin` hệ thống, **hoặc**
- `owner` đang `active` của công ty sở hữu job, **hoặc**
- Người phụ trách hiện tại của job (`job.assignedTo || job.postedBy`).
- Nếu tin đã được assign cho người khác, người tạo ban đầu (`postedBy`, nếu là `member`) **không** có quyền gửi kháng cáo.

### 3.2. Điều kiện hợp lệ để tạo kháng cáo
- Tin tuyển dụng phải đang có `jobs.status === 'ai_flagged'`.
- Tin chưa có đơn kháng cáo nào ở trạng thái `'pending'`.
- `reason` sau khi trim phải từ **10 đến 2000 ký tự**.

### 3.3. Ai được xem trạng thái & lịch sử kháng cáo?
- **Employer thuộc cùng công ty**: được xem trạng thái và lịch sử kháng cáo của tin trên `JobDetailView` (đồng bộ với quyền xem danh sách tin công ty của `member`).
- **Admin**: xem toàn bộ danh sách kháng cáo của hệ thống và xử lý duyệt/từ chối.

### 3.4. Tương tác với các luồng khác
- **Khi đang có kháng cáo `pending`, Employer sửa tin rồi bấm "Gửi duyệt lại AI" (`jobService.submit`)**:
  - **Phương án khuyến nghị**: Trong `jobService.submit`, nếu job đang có appeal `pending` thì tự động chuyển appeal đó sang `rejected` (với `adminNote = 'Hệ thống tự đóng do nhà tuyển dụng đã chỉnh sửa và gửi AI quét lại'`) trước khi chuyển job sang `ai_scanning`, **hoặc** chặn không cho gửi AI quét lại khi đang có appeal `pending`. *(Nên chọn tự đóng hoặc chặn rõ ràng để tránh trường hợp job đã `live` qua AI mà Admin vẫn thấy đơn kháng cáo `pending`.)*
- **Khi Admin duyệt (`approved`)**:
  - Cập nhật `job_appeals`: `status = 'approved'`, `reviewedBy = adminId`, `reviewedAt = now()`, `adminNote`.
  - Cập nhật `jobs`: `status = 'live'`, `publishedAt = existing.publishedAt ?? now()`, `updatedAt = now()`.
  - Đẩy `jobEmbeddingQueue.add('embed-job', { jobId })` để đảm bảo tin lên `live` có embedding cho tìm kiếm semantic/matching.
- **Khi Admin từ chối (`rejected`)**:
  - Cập nhật `job_appeals`: `status = 'rejected'`, `reviewedBy = adminId`, `reviewedAt = now()`, `adminNote` (bắt buộc nhập lý do từ chối).
  - Giữ nguyên `jobs.status = 'ai_flagged'`. Employer có thể sửa tin rồi gửi AI quét lại hoặc gửi kháng cáo mới.

---

## 4. Thiết kế Backend API

Tuân thủ luồng chuẩn: `router` → `controller` → `service` → `db`, validate bằng **Zod**, lỗi throw `AppError`, log bằng `pino`.

### 4.1. Employer Endpoints

#### 1) Gửi kháng cáo
- **Endpoint**: `POST /api/v1/jobs/:id/appeals`
- **Middleware**: `auth`, `role('employer', 'admin')`, `validate(createAppealSchema)`
- **Body**:
  ```json
  {
    "reason": "Nội dung tin tuyển dụng sử dụng thuật ngữ chuyên ngành bảo mật, không phải nội dung lừa đảo..."
  }
  ```
- **Response (`201 Created`)**:
  ```json
  {
    "success": true,
    "data": {
      "id": "uuid",
      "jobId": "uuid",
      "scanId": "uuid | null",
      "status": "pending",
      "reason": "...",
      "createdAt": "2026-11-28T09:30:00.000Z"
    }
  }
  ```
- **Mã lỗi**:
  - `404 NOT_FOUND`: Job không tồn tại.
  - `403 FORBIDDEN`: Không phải `owner` hoặc người phụ trách (`assignedTo || postedBy`).
  - `400 INVALID_STATUS`: Job không ở trạng thái `ai_flagged`.
  - `409 APPEAL_ALREADY_PENDING`: Tin đã có đơn kháng cáo đang chờ xử lý.

#### 2) Lấy lịch sử kháng cáo của 1 job
- **Endpoint**: `GET /api/v1/jobs/:id/appeals`
- **Middleware**: `auth`, `role('employer', 'admin')`
- **Quyền**: User là `admin` hoặc active member của `job.companyId`.
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "uuid",
        "jobId": "uuid",
        "scanId": "uuid | null",
        "reason": "...",
        "status": "rejected",
        "adminNote": "Vui lòng bổ sung khoảng lương rõ ràng và xoá link ngoài.",
        "appealedByUser": { "id": "uuid", "fullName": "Nguyễn Văn A", "email": "..." },
        "reviewedByUser": { "id": "uuid", "fullName": "Admin", "email": "..." },
        "reviewedAt": "2026-11-28T10:00:00.000Z",
        "createdAt": "2026-11-28T09:30:00.000Z"
      }
    ]
  }
  ```

### 4.2. Admin Endpoints

#### 1) Danh sách đơn kháng cáo
- **Endpoint**: `GET /api/v1/admin/job-appeals`
- **Middleware**: `auth`, `role('admin')`, `validate(listAppealsQuerySchema)`
- **Query**: `?status=pending|approved|rejected&search=...&page=1&limit=12`
- **Response (`200 OK`)**:
  ```json
  {
    "success": true,
    "data": [
      {
        "id": "uuid",
        "status": "pending",
        "reason": "...",
        "createdAt": "...",
        "job": {
          "id": "uuid",
          "title": "Senior Security Engineer",
          "slug": "...",
          "status": "ai_flagged",
          "companyName": "ACME VN"
        },
        "latestScan": {
          "id": "uuid",
          "verdict": "flagged",
          "score": 45,
          "flagsCount": 2
        },
        "appealedByUser": { "id": "uuid", "fullName": "...", "email": "..." }
      }
    ],
    "pagination": { "page": 1, "limit": 12, "total": 5, "totalPages": 1 },
    "counts": { "pending": 5, "approved": 12, "rejected": 3 }
  }
  ```

#### 2) Xem chi tiết 1 đơn kháng cáo (tuỳ chọn nếu modal Admin cần full flags + nội dung job)
- **Endpoint**: `GET /api/v1/admin/job-appeals/:appealId`
- Trả về đầy đủ thông tin job (`description`, `requirements`, `salary`, `location`...), danh sách `job_ai_flags` của lần scan gần nhất, và thông tin đơn kháng cáo.

#### 3) Duyệt hoặc Từ chối kháng cáo
- **Endpoint**: `PATCH /api/v1/admin/job-appeals/:appealId/review`
- **Middleware**: `auth`, `role('admin')`, `validate(reviewAppealSchema)`
- **Body**:
  ```json
  {
    "decision": "approved",
    "adminNote": "Đã kiểm tra nội dung hợp lệ, mở hiển thị tin."
  }
  ```
  - Validate Zod: khi `decision === 'rejected'`, bắt buộc `adminNote` không rỗng (tối thiểu 5 ký tự).
- **Side-effects sau khi review thành công**:
  1. Lưu DB trong transaction (`job_appeals` + `jobs` nếu `approved`).
  2. Nếu `approved`, enqueue `jobEmbeddingQueue` để index embedding.
  3. Tạo thông báo in-app (`notificationService`) + emit socket (ví dụ `job:appeal-reviewed`) tới `appeal.appealedBy` và `job.assignedTo || job.postedBy` (dùng `Set<string>` tránh trùng).

---

## 5. Thiết kế Frontend

### 5.1. Service API (`frontend/src/services/jobAppeal.api.ts` hoặc gộp vào `job.api.ts`)
- `createAppeal(jobId: string, payload: { reason: string })`
- `listJobAppeals(jobId: string)`
- `adminListAppeals(params)`
- `adminGetAppealDetail(appealId: string)`
- `adminReviewAppeal(appealId: string, payload: { decision: 'approved' | 'rejected'; adminNote?: string })`

### 5.2. Phía Employer — `JobDetailView.vue` & `JobAppealModal.vue`
1. **Thanh Header nút thao tác** (`frontend/src/views/employer/JobDetailView.vue`, cạnh nút `Gửi duyệt lại AI`):
   - Chỉ hiển thị khi `job.status === 'ai_flagged'`.
   - Nếu đang có đơn kháng cáo `pending`: hiển thị nút/badge disabled **"Đang chờ Admin duyệt"** (tooltip: *"Đơn kháng cáo đã được gửi và đang chờ Admin xem xét"*).
   - Nếu chưa có đơn `pending`: hiển thị nút **"Kháng cáo"** (`Flag` / `MessageSquareWarning` icon); bị disabled nếu `!canEditJob` (tooltip: *"Chỉ chủ công ty hoặc người phụ trách tin mới có thể gửi kháng cáo"*).
2. **Banner trạng thái trong card `AI Kiểm duyệt`**:
   - Lấy `latestAppeal = appeals[0]`.
   - `status === 'pending'`: Banner vàng hiển thị *"Đang chờ Admin duyệt kháng cáo"*, thời gian gửi, người gửi và nội dung `reason`.
   - `status === 'rejected'`: Banner đỏ hiển thị *"Kháng cáo bị từ chối"*, lý do phản hồi `adminNote` của Admin, kèm gợi ý sửa tin hoặc gửi kháng cáo lại.
   - `status === 'approved'`: Banner xanh (nếu còn xem lại lịch sử) *"Kháng cáo đã được Admin chấp nhận"*.
3. **Modal `frontend/src/components/employer/JobAppealModal.vue`**:
   - Hiển thị tiêu đề tin + số cờ AI đang gắn (tóm tắt ngắn).
   - Form `vee-validate` + `Zod`: `textarea` nhập lý do kháng cáo (10–2000 ký tự, có bộ đếm ký tự).
   - Submit → gọi `createAppeal`, đóng modal, push toast thành công, reload `appeals` (và `loadAll()` nếu cần).

### 5.3. Phía Admin — Chọn 1 trong 2 vị trí đặt UI
- **Phương án A (Tích hợp vào `/admin/jobs` — `AllJobsView.vue`)**:
  - Thêm tab/filter nhanh **"Kháng cáo chờ duyệt"** (kèm badge số lượng `counts.pending`).
  - Mỗi dòng có nút **"Xem kháng cáo"** mở modal `AdminJobAppealReviewModal.vue`.
- **Phương án B (Tách trang riêng `/admin/appeals` — `AdminJobAppealsView.vue`)** *(khuyên dùng nếu muốn tách bạch rõ)*:
  - Thêm mục **"Kháng cáo tin"** trong `AdminSidebar.vue` (dưới mục `Việc làm`), có badge số đơn `pending` giống `Reports`.
  - Bảng gồm: Tin tuyển dụng, Công ty, Người kháng cáo, Số cờ AI, Lý do kháng cáo, Trạng thái, Ngày gửi, Thao tác (**Xem & Duyệt**).
  - Trong `AdminJobAppealReviewModal.vue`:
    - Chia 2 cột hoặc 2 phần: (1) Nội dung tin + danh sách `job_ai_flags` (quote + reasoning) và (2) Lý do kháng cáo của Employer + ô nhập `adminNote` + 2 nút **Chấp nhận (Đưa lên Live)** / **Từ chối (Giữ gắn cờ)**.

---

## 6. Checklist Triển khai & Kiểm thử

### 6.1. Thứ tự thực hiện
1. **DB**: Tạo `jobAppeals.ts` + cập nhật `enums.ts`, `schema/index.ts`, chạy migration.
2. **Backend**: Thêm validator Zod → `jobAppeal.service.ts` → `jobAppeal.controller.ts` → gắn vào `job.router.ts` & `admin.router.ts`; cập nhật xử lý appeal `pending` trong `jobService.submit`.
3. **Frontend Employer**: Thêm API client → `JobAppealModal.vue` → tích hợp vào `JobDetailView.vue` (nút header, banner, lịch sử, realtime listener nếu có).
4. **Frontend Admin**: Tạo `AdminJobAppealsView.vue` (hoặc tab trong `AllJobsView.vue`) + `AdminJobAppealReviewModal.vue` + router/sidebar.
5. **Verify**: Chạy `npm run typecheck` cho `backend/` và `frontend/`, viết unit/integration test cho phân quyền, trạng thái hợp lệ, và luồng approve/reject.

### 6.2. Các case cần test
- [ ] `member` khác không có quyền gửi kháng cáo (`403`), nút bị disable trên UI.
- [ ] `owner` hoặc `assignedTo` gửi kháng cáo thành công khi job đang `ai_flagged`.
- [ ] Tin đang `live` / `draft` / `closed` không gửi kháng cáo được (`400`).
- [ ] Gửi 2 lần liên tiếp khi đang `pending` → bị chặn `409`.
- [ ] Admin duyệt `approved` → `job_appeals.status = 'approved'`, `jobs.status = 'live'`, tin xuất hiện trên trang public, có embedding.
- [ ] Admin từ chối `rejected` thiếu `adminNote` → `400`; đủ `adminNote` → `jobs.status` vẫn là `ai_flagged`, Employer thấy được `adminNote` và có thể sửa tin / kháng cáo lại.
