# Kế hoạch chuyển đổi logic xuất CSV sang Backend Worker

Hiện tại, tính năng "Xuất CSV" ở các trang Admin (Người dùng, Công ty, Jobs) đang được xử lý hoàn toàn ở Frontend (gọi API lấy toàn bộ danh sách bằng `limit` lớn, sau đó dùng JS tạo file `Blob`).
Hạn chế của cách này là khi dữ liệu vượt quá `limit` sẽ bị thiếu data, hoặc nếu tăng `limit` lên quá lớn sẽ gây quá tải bộ nhớ Backend (OOM) và treo trình duyệt.

Để giải quyết triệt để, sau này hệ thống cần chuyển logic xuất file của Admin về **Backend Worker** (giống như cách đã làm với chức năng xuất hồ sơ ứng viên `export-applications`).

Dưới đây là Note kỹ thuật chi tiết để sau này triển khai ở Backend:

## 1. Kiến trúc tổng quan

*   **API Trigger:** Frontend gọi API `POST /admin/export/:type` (vd: `type = 'users' | 'companies' | 'jobs'`), gửi kèm theo bộ lọc (filters) hiện tại.
*   **Queue (BullMQ):** Backend xác thực (Admin Role), tạo 1 job trong `exportQueue` mang tên `export-admin-data`. Payload chứa loại dữ liệu cần xuất và bộ lọc.
*   **Worker (`export.worker.ts`):** 
    *   Nhận job, query Database theo từng batch nhỏ (vd: dùng `limit 1000, offset 0`, sau đó `offset 1000`...) để không làm tràn RAM.
    *   Sử dụng thư viện tạo CSV stream (như `fast-csv`) để ghi dữ liệu trực tiếp vào một file tạm hoặc upload dạng Multipart trực tiếp lên **MinIO/S3**.
*   **Notification (Socket.io):** Khi MinIO đã nhận xong file, Worker lấy URL file (Presigned URL) và bắn socket event (qua `notificationGateway`) về cho Admin đang request để hiện thông báo tải xuống.

## 2. Thiết kế chi tiết cần làm (Backend)

### A. Thêm API Route mới (ví dụ trong `router/admin.ts`)
```typescript
adminRouter.post(
  '/export/:resourceType', 
  auth, 
  adminOnly, 
  validate(exportAdminSchema, 'body'), // Validate resourceType (users, jobs, companies) & filters
  adminController.requestExport
);
```

### B. Hàm Controller / Service
```typescript
// Trong admin.service.ts
export const requestExport = async (
  resourceType: 'users' | 'jobs' | 'companies',
  filters: any,
  requestedBy: string
) => {
  // Push vào BullMQ
  await exportQueue.add('export-admin-data', {
    resourceType,
    filters,
    requestedBy
  });
};
```

### C. Cập nhật `export.worker.ts`
Thêm logic xử lý cho job `export-admin-data`.
Mã giả cho Worker xử lý xuất Jobs:

```typescript
if (job.name === 'export-admin-data') {
  const { resourceType, filters, requestedBy } = job.data;
  
  // 1. Tạo file tạm hoặc stream trực tiếp lên MinIO
  let csvString = ''; // Hoặc dùng WriteStream cho chuẩn
  
  if (resourceType === 'jobs') {
    csvString += 'Tiêu đề,Công ty,Lương,Trạng thái,Ngày hết hạn,Lượt xem,Ứng tuyển\n';
    
    // Dùng vòng lặp lấy theo batch để không sập server
    let offset = 0;
    const batchSize = 1000;
    let hasMore = true;
    
    while (hasMore) {
      const batch = await db.query.jobs.findMany({
        where: buildWhereClause(filters), // Build query từ filters
        limit: batchSize,
        offset: offset,
        with: { company: true }
      });
      
      if (batch.length === 0) {
        hasMore = false;
        break;
      }
      
      // Chuyển batch thành CSV và nối vào Stream
      batch.forEach(j => {
         const row = [j.title, j.company?.name, j.salaryRange, j.status, j.expiresAt, j.viewCount, j.applyCount];
         // Escape CSV và thêm vào stream
      });
      
      offset += batchSize;
    }
  } else if (resourceType === 'companies') {
     // Tương tự cho companies
  } else if (resourceType === 'users') {
     // Tương tự cho users
  }

  // 2. Upload file lên MinIO
  const fileName = `admin-export-${resourceType}-${Date.now()}.csv`;
  await s3.putObject({
    Bucket: env.MINIO_BUCKET,
    Key: `exports/${fileName}`,
    Body: csvString, // Trọng thực tế nên truyền buffer hoặc stream
    ContentType: 'text/csv'
  });
  const fileUrl = await getPublicUrl(`exports/${fileName}`);

  // 3. Gửi thông báo cho Admin qua Socket.io
  notificationGateway.to(`user:${requestedBy}`).emit('export_ready', {
    message: `Xuất dữ liệu ${resourceType} thành công`,
    url: fileUrl
  });
}
```

## 3. Thiết kế chi tiết cần làm (Frontend)

*   Sửa hàm `exportCSV()` trong các file View của Admin (vd: `CompaniesView.vue`).
*   Thay vì gọi API `list()` và tự làm CSV, chỉ cần gọi `POST /admin/export/companies` với payload là các filter hiện tại.
*   Hiện Toast thông báo: *"Yêu cầu xuất dữ liệu đã được gửi. Hệ thống đang xử lý và sẽ thông báo khi hoàn tất."*
*   (Lắng nghe Socket): Lắng nghe event `export_ready` (có thể lắng nghe chung ở `AdminLayout.vue`). Khi nhận được, mở ra link `url` để tải file.
