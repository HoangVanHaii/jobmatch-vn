<script setup lang="ts">
import { ref, watch } from 'vue';
import dayjs from 'dayjs';
import { CalendarClock, Ban, Loader2 } from 'lucide-vue-next';
import type { SubscriptionHistoryItem, SubscriptionStatus } from '@/types/billing';
import { STATUS_META } from '@/constants/subscription';
import { formatDateShort } from '@/utils/format';

const props = defineProps<{
  target: SubscriptionHistoryItem | null;
  activeSubOfTargetUser: SubscriptionHistoryItem | null;
  renewing?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'confirm', payload: { newExpiry: string; autoCancelPrevious: boolean }): void;
}>();

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const renewValue = ref('');
const renewMin = ref('');
const autoCancelPreviousActive = ref(true);

watch(
  () => props.target,
  (tgt) => {
    if (!tgt) return;
    renewMin.value = toLocalInput(new Date().toISOString());
    const base = tgt.status === 'active' ? dayjs(tgt.expiresAt) : dayjs();
    renewValue.value = toLocalInput(base.add(tgt.planDurationDays, 'day').toISOString());
    autoCancelPreviousActive.value = true;
  },
  { immediate: true },
);

function handleConfirm() {
  emit('confirm', {
    newExpiry: renewValue.value,
    autoCancelPrevious: autoCancelPreviousActive.value,
  });
}
</script>

<template>
  <Transition name="modal-fade">
    <div
      v-if="target"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      @click.self="!renewing && emit('close')"
    >
      <div
        class="anim-card w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        role="dialog"
        aria-modal="true"
      >
        <div class="mb-4 flex items-center gap-3">
          <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eff6ff]">
            <CalendarClock class="h-5 w-5 text-[#2a78d6]" />
          </div>
          <div class="min-w-0">
            <h3 class="text-[17px] font-bold leading-snug text-[#17243a]">
              {{ target.status !== 'active' ? 'Gia hạn & Kích hoạt lại' : 'Gia hạn Subscription' }}
            </h3>
            <p class="mt-0.5 text-xs text-[#8298b8]">
              Chọn ngày hết hạn mới (mặc định +1 chu kỳ gói)
            </p>
          </div>
        </div>

        <!-- Cảnh báo nếu user đang có 1 gói khác đang chạy -->
        <div
          v-if="target.status !== 'active' && activeSubOfTargetUser"
          class="mb-4 rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-xs text-amber-900"
        >
          <div class="flex items-start gap-2.5">
            <Ban class="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <div class="min-w-0">
              <p class="font-bold text-[#17243a]">
                Người dùng này đang có 1 gói đang chạy khác:
              </p>
              <p class="mt-0.5 text-amber-800">
                Gói <strong>{{ activeSubOfTargetUser.planName }}</strong> (hết hạn: {{ formatDateShort(activeSubOfTargetUser.expiresAt) }}).
              </p>
              <label class="mt-2.5 flex items-center gap-2 cursor-pointer font-medium text-[#17243a]">
                <input
                  v-model="autoCancelPreviousActive"
                  type="checkbox"
                  class="h-4 w-4 rounded border-amber-300 text-[#2a78d6] focus:ring-blue-200"
                />
                <span>Tự động huỷ gói cũ để kích hoạt gói này</span>
              </label>
            </div>
          </div>
        </div>

        <div
          v-else-if="target.status !== 'active'"
          class="mb-4 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs leading-relaxed text-[#1d4ed8]"
        >
          Đơn này đang ở trạng thái
          <strong>{{ STATUS_META[target.status as SubscriptionStatus]?.label }}</strong> — bấm
          <strong>Lưu gia hạn</strong> sẽ kích hoạt lại gói (chuyển sang
          <strong>Đang chạy</strong>) với thời hạn mới.
        </div>

        <div class="mb-4 rounded-xl border border-gray-100 bg-slate-50 px-4 py-3">
          <p class="truncate text-sm font-semibold text-[#17243a]">
            {{ target.planName }}
          </p>
          <p class="mt-0.5 truncate text-xs text-[#8298b8]">
            {{ target.userFullName ?? target.userEmail ?? target.userId }}
            · Hết hạn cũ: {{ formatDateShort(target.expiresAt) }}
          </p>
        </div>

        <label class="mb-1.5 block text-xs font-semibold text-[#17243a]">
          Thời điểm hết hạn mới
        </label>
        <input
          v-model="renewValue"
          type="datetime-local"
          :min="renewMin"
          class="mb-6 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm text-[#17243a] outline-none transition focus:border-[#2a78d6] focus:ring-2 focus:ring-blue-100"
        />

        <div class="flex justify-end gap-2.5">
          <button
            type="button"
            :disabled="renewing"
            class="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-[#536a8d] transition hover:bg-slate-50 disabled:opacity-50"
            @click="emit('close')"
          >
            Đóng
          </button>
          <button
            type="button"
            :disabled="renewing"
            class="inline-flex items-center gap-1.5 rounded-xl bg-[#2a78d6] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#1d4ed8] disabled:opacity-50"
            @click="handleConfirm"
          >
            <Loader2 v-if="renewing" class="h-4 w-4 animate-spin" />
            {{ renewing ? 'Đang lưu...' : 'Lưu gia hạn' }}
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
