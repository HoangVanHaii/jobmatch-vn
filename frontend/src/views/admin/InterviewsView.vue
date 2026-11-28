<script setup lang="ts">
/**
 * InterviewsView — Quản lý phỏng vấn toàn sàn (Admin)
 *
 * TODO: Phát triển sau
 *
 * Dữ liệu nguồn: Table `interviews`
 * Schema: id, applicationId, scheduledAt, durationMin, interviewType, status,
 *         meetingLink, interviewerName, notes, createdAt, updatedAt
 *
 * interviewType: 'online' | 'offline' | 'phone'
 * status: 'scheduled' | 'completed' | 'cancelled' | 'no_show'
 *
 * API hiện có:
 *   - GET /interviews  → Lấy danh sách phỏng vấn (cần thêm admin scope)
 *
 * API cần bổ sung:
 *   - GET /admin/interviews?status=&date=&type=&page=
 *     → Admin xem tất cả phỏng vấn trên sàn
 *   - GET /admin/interviews/stats
 *     → { today: N, thisWeek: N, byStatus: {...}, byType: {...} }
 *
 * UI dự kiến:
 *   - Calendar view (tuần/tháng) + List view toggle
 *   - Bộ lọc: ngày, loại (online/offline/phone), trạng thái
 *   - Table: Ứng viên | Vị trí | Nhà tuyển dụng | Thời gian | Loại | Trạng thái
 */
</script>

<template>
  <div class="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center p-8">
    <div class="w-16 h-16 rounded-2xl bg-violet-50 flex items-center justify-center">
      <svg class="w-8 h-8 text-violet-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
      </svg>
    </div>

    <div>
      <h1 class="text-xl font-bold text-slate-800">Quản lý Phỏng vấn</h1>
      <p class="text-sm text-slate-500 mt-1">Tính năng đang được phát triển</p>
    </div>

    <div class="bg-white border border-slate-200 rounded-2xl p-5 max-w-md w-full text-left shadow-sm">
      <p class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">📋 Kế hoạch phát triển</p>
      <ul class="space-y-2 text-sm text-slate-600">
        <li class="flex items-start gap-2">
          <span class="text-violet-500 mt-0.5">→</span>
          Calendar view + List view: xem lịch phỏng vấn toàn sàn theo ngày/tuần
        </li>
        <li class="flex items-start gap-2">
          <span class="text-violet-500 mt-0.5">→</span>
          API: <code class="text-xs bg-slate-100 px-1.5 py-0.5 rounded font-mono">GET /admin/interviews</code> (cần thêm admin scope)
        </li>
        <li class="flex items-start gap-2">
          <span class="text-violet-500 mt-0.5">→</span>
          Thống kê: Hôm nay / Tuần này · Online / Offline / Phone
        </li>
        <li class="flex items-start gap-2">
          <span class="text-violet-500 mt-0.5">→</span>
          Trạng thái: Scheduled → Completed / Cancelled / No-show
        </li>
      </ul>
    </div>

    <p class="text-xs text-slate-400">
      Dữ liệu nguồn: Table <code class="bg-slate-100 px-1 rounded font-mono">interviews</code> ·
      Liên kết: <code class="bg-slate-100 px-1 rounded font-mono">applications</code> + <code class="bg-slate-100 px-1 rounded font-mono">users</code>
    </p>
  </div>
</template>
