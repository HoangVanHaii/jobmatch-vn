<script setup lang="ts">
import { Ban, Loader2 } from 'lucide-vue-next';
import type { SubscriptionHistoryItem } from '@/types/billing';
import { formatDateShort } from '@/utils/format';

const props = defineProps<{
  target: SubscriptionHistoryItem | null;
  cancelling?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm', target: SubscriptionHistoryItem): void;
}>();
</script>

<template>
  <Transition name="modal-fade">
    <div
      v-if="target"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      @click.self="!cancelling && emit('close')"
    >
      <div
        class="anim-card w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        role="dialog"
        aria-modal="true"
      >
        <div class="mb-4 flex items-center gap-3">
          <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-100">
            <Ban class="h-5 w-5 text-amber-600" />
          </div>
          <div class="min-w-0">
            <h3 class="text-[17px] font-bold leading-snug text-[#17243a]">
              Huỷ gói đăng ký này?
            </h3>
            <p class="mt-0.5 text-xs text-[#8298b8]">
              Người dùng sẽ mất quyền lợi của gói ngay lập tức
            </p>
          </div>
        </div>

        <div class="mb-4 rounded-xl border border-gray-100 bg-slate-50 px-4 py-3">
          <p class="truncate text-sm font-semibold text-[#17243a]">
            {{ target.planName }}
          </p>
          <p class="mt-0.5 truncate text-xs text-[#8298b8]">
            {{ target.userFullName ?? target.userEmail ?? target.userId }}
            · Hết hạn: {{ formatDateShort(target.expiresAt) }}
          </p>
        </div>

        <p class="mb-6 text-xs leading-relaxed text-[#536a8d]">
          Đơn đăng ký sẽ chuyển sang trạng thái
          <strong class="text-[#17243a]">Đã huỷ</strong>. Bạn vẫn có thể bấm
          <strong class="text-[#17243a]">Kích hoạt lại</strong> bất cứ lúc nào nếu cần khôi phục.
        </p>

        <div class="flex justify-end gap-2.5">
          <button
            type="button"
            :disabled="cancelling"
            class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-[#536a8d] transition hover:bg-slate-50 disabled:opacity-50"
            @click="emit('close')"
          >
            Giữ nguyên
          </button>
          <button
            type="button"
            :disabled="cancelling"
            class="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
            @click="emit('confirm', target)"
          >
            <Loader2 v-if="cancelling" class="h-4 w-4 animate-spin" />
            {{ cancelling ? 'Đang xử lý...' : 'Xác nhận huỷ gói' }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
@keyframes fadeSlideUp {
  from {
    opacity: 0;
    transform: translateY(14px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.anim-card {
  animation: fadeSlideUp 0.35s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.modal-fade-enter-active,
.modal-fade-leave-active {
  transition: opacity 0.18s ease;
}

.modal-fade-enter-from,
.modal-fade-leave-to {
  opacity: 0;
}
</style>
