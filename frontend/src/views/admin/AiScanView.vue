<script setup lang="ts">
/**
 * AiScanView — Quản lý AI Scan & Review Job Bị Flag (Admin)
 *
 * TODO: Phát triển sau
 *
 * Dữ liệu nguồn: Table `jobs` (status = 'ai_flagged' | 'ai_scanning')
 * Liên kết: Table `companies` (người đăng job)
 *
 * jobStatusEnum: 'draft' | 'pending' | 'ai_scanning' | 'ai_flagged' | 'live' | 'expired' | 'closed'
 *
 * Flow AI Scan:
 *   Employer đăng job → status = 'pending'
 *   AI scan bắt đầu  → status = 'ai_scanning'
 *   AI phát hiện vấn đề → status = 'ai_flagged'  ← Admin cần review ở đây
 *   Admin duyệt qua  → status = 'live'
 *   Admin từ chối   → status = 'closed' (kèm lý do)
 *
 * API hiện có:
 *   - GET /admin/jobs?status=ai_flagged  → Lấy job đang bị flag
 *   - GET /admin/jobs/counts → { byStatus: { ai_flagged: N } }
 *
 * API cần bổ sung:
 *   - GET /admin/jobs/:id/scan-result → Xem chi tiết kết quả AI scan
 *   - POST /admin/jobs/:id/approve    → Duyệt job qua (live)
 *   - POST /admin/jobs/:id/reject     → Từ chối job (closed + gửi email lý do)
 *   - POST /admin/jobs/:id/rescan     → Force re-scan
 *
 * UI dự kiến:
 *   - Queue list: Job bị flag cần review (badge count ở sidebar)
 *   - Detail panel: Tiêu đề job + Lý do AI flag + Nội dung đầy đủ
 *   - Action buttons: Duyệt / Từ chối (kèm lý do) / Re-scan
 *   - Thống kê: Đang scan / Bị flag / Đã duyệt hôm nay
 */
</script>

<template>
  <div class="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center p-8">
    <div class="w-16 h-16 rounded-2xl bg-amber-50 flex items-center justify-center">
      <svg class="w-8 h-8 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
        <path stroke-linecap="round" stroke-linejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456z" />
      </svg>
    </div>

    <div>
      <h1 class="text-xl font-bold text-slate-800">AI Scan — Review Job Bị Flag</h1>
      <p class="text-sm text-slate-500 mt-1">Tính năng đang được phát triển</p>
    </div>

    <!-- AI Flow diagram -->
    <div class="bg-white border border-slate-200 rounded-2xl p-5 max-w-lg w-full text-left shadow-sm">
      <p class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">🤖 Luồng AI Scan</p>
      <div class="flex items-center gap-1 text-xs flex-wrap justify-center mb-4">
        <span class="bg-slate-100 text-slate-600 px-2 py-1 rounded-lg font-mono">pending</span>
        <span class="text-slate-400">→</span>
        <span class="bg-blue-100 text-blue-700 px-2 py-1 rounded-lg font-mono">ai_scanning</span>
        <span class="text-slate-400">→</span>
        <span class="bg-amber-100 text-amber-700 px-2 py-1 rounded-lg font-mono font-bold">ai_flagged ← bạn ở đây</span>
        <span class="text-slate-400">→</span>
        <span class="bg-emerald-100 text-emerald-700 px-2 py-1 rounded-lg font-mono">live</span>
      </div>

      <p class="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">📋 Kế hoạch phát triển</p>
      <ul class="space-y-2 text-sm text-slate-600">
        <li class="flex items-start gap-2">
          <span class="text-amber-500 mt-0.5">→</span>
          Queue các job đang bị AI flag — cần admin review thủ công
        </li>
        <li class="flex items-start gap-2">
          <span class="text-amber-500 mt-0.5">→</span>
          API: <code class="text-xs bg-slate-100 px-1.5 py-0.5 rounded font-mono">GET /admin/jobs?status=ai_flagged</code> (đã có)
        </li>
        <li class="flex items-start gap-2">
          <span class="text-amber-500 mt-0.5">→</span>
          API cần thêm: <code class="text-xs bg-slate-100 px-1.5 py-0.5 rounded font-mono">/admin/jobs/:id/approve</code> + <code class="text-xs bg-slate-100 px-1.5 py-0.5 rounded font-mono">/reject</code>
        </li>
        <li class="flex items-start gap-2">
          <span class="text-amber-500 mt-0.5">→</span>
          Hiển thị lý do AI flag + nội dung job để admin ra quyết định
        </li>
        <li class="flex items-start gap-2">
          <span class="text-amber-500 mt-0.5">→</span>
          Badge số lượng job đang chờ duyệt tại sidebar menu
        </li>
      </ul>
    </div>

    <p class="text-xs text-slate-400">
      Dữ liệu nguồn: Table <code class="bg-slate-100 px-1 rounded font-mono">jobs</code> (status = <code class="bg-amber-100 text-amber-700 px-1 rounded font-mono">ai_flagged</code>)
    </p>
  </div>
</template>
