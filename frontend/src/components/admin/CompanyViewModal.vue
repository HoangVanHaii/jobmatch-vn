<script setup lang="ts">
/**
 * CompanyViewModal — Modal xem chi tiết công ty (read-only).
 * Nhận prop `company` trực tiếp từ mảng list (API list đã trả đủ data,
 * không cần gọi thêm API).
 */
import { computed } from 'vue';
import AdminModal from './AdminModal.vue';
import CompanyStatusBadge from './CompanyStatusBadge.vue';
import type { Company } from '@/types/company';
import { formatDate } from '@/utils/format';
import {
  MapPin, Globe, Calendar, Users, Briefcase, Mail,
  AlignLeft, Award, Sparkles, Building2, Facebook,
} from 'lucide-vue-next';

const props = defineProps<{
  open: boolean;
  company: Company | null;
}>();

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void;
}>();

function companyInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

function companyGradient(name: string): string {
  const palette: [string, string][] = [
    ['#192a56', '#2563eb'], ['#1e3a8a', '#3b82f6'], ['#1d4ed8', '#60a5fa'],
    ['#334155', '#2563eb'],
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  const [c1, c2] = palette[Math.abs(hash) % palette.length];
  return `linear-gradient(135deg, ${c1} 0%, ${c2} 100%)`;
}

const address = computed(() => {
  if (!props.company?.address) return null;
  const a = props.company.address as Record<string, string>;
  const parts = [a.detail, a.district, a.city].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
});

const benefits = computed(() => {
  if (!props.company?.metadata) return [];
  const meta = props.company.metadata as Record<string, unknown>;
  return Array.isArray(meta.benefits) ? (meta.benefits as string[]) : [];
});

const establishedYear = computed(() => {
  if (!props.company?.metadata) return null;
  const meta = props.company.metadata as Record<string, unknown>;
  return meta.establishedYear ?? null;
});

const social = computed(() => {
  if (!props.company?.social) return null;
  return props.company.social as Record<string, string>;
});
</script>

<template>
  <AdminModal :open="open" title="Hồ sơ Công ty" size="xl" @update:open="emit('update:open', $event)">
    <template v-if="company">
      <div class="space-y-5">

        <!-- 1. Header: Avatar + Tên + Badge -->
        <div class="flex flex-col sm:flex-row sm:items-start gap-5">
          <!-- Logo / Avatar gradient -->
          <div
            v-if="company.logoUrl"
            class="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-gray-100 shadow-sm"
          >
            <img :src="company.logoUrl" :alt="company.name" class="h-full w-full object-contain p-1" />
          </div>
          <div
            v-else
            class="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-2xl font-bold text-white shadow-sm"
            :style="{ background: companyGradient(company.name) }"
          >
            {{ companyInitials(company.name) }}
          </div>

          <div class="flex-1 min-w-0 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-xl font-bold text-gray-900 leading-tight">{{ company.name }}</h2>
              <CompanyStatusBadge :status="company.status" />
            </div>
            <div class="flex flex-wrap items-center gap-4 text-sm text-gray-500">
              <span v-if="company.industry" class="flex items-center gap-1.5">
                <Briefcase class="h-4 w-4 text-gray-400 shrink-0" />
                {{ company.industry }}
              </span>
              <span v-if="company.sizeRange" class="flex items-center gap-1.5">
                <Users class="h-4 w-4 text-gray-400 shrink-0" />
                {{ company.sizeRange }} nhân viên
              </span>
              <span v-if="company.jobCount !== undefined" class="flex items-center gap-1.5">
                <Briefcase class="h-4 w-4 text-gray-400 shrink-0" />
                {{ company.liveJobCount ?? 0 }} / {{ company.jobCount }} tin đang tuyển
              </span>
              <span class="flex items-center gap-1.5">
                <Calendar class="h-4 w-4 text-gray-400 shrink-0" />
                Tham gia: {{ formatDate(company.createdAt) }}
              </span>
            </div>
          </div>
        </div>

        <!-- 2. Giới thiệu -->
        <div v-if="company.description" class="rounded-xl bg-gray-50 p-4">
          <div class="flex items-center gap-2 mb-2">
            <AlignLeft class="h-4 w-4 text-blue-600" />
            <h3 class="font-semibold text-gray-900">Giới thiệu</h3>
          </div>
          <p class="text-sm text-gray-600 whitespace-pre-wrap leading-relaxed">{{ company.description }}</p>
        </div>

        <!-- 3. Liên hệ & Mạng xã hội -->
        <div>
          <h3 class="font-semibold text-gray-900 mb-3">Liên hệ & Mạng xã hội</h3>
          <div class="space-y-2 text-sm text-gray-600">
            <div v-if="company.email" class="flex items-center gap-2">
              <Mail class="h-4 w-4 shrink-0 text-gray-400" />
              <a :href="`mailto:${company.email}`" class="truncate hover:text-blue-600 hover:underline">
                {{ company.email }}
              </a>
            </div>
            <div v-if="company.website" class="flex items-center gap-2">
              <Globe class="h-4 w-4 shrink-0 text-gray-400" />
              <a :href="company.website" target="_blank" rel="noopener noreferrer" class="truncate hover:text-blue-600 hover:underline">
                {{ company.website }}
              </a>
            </div>
            <div v-if="address" class="flex items-start gap-2">
              <MapPin class="h-4 w-4 shrink-0 text-gray-400 mt-0.5" />
              <span>{{ address }}</span>
            </div>
            <div v-if="social?.facebook" class="flex items-center gap-2">
              <Facebook class="h-4 w-4 shrink-0 text-blue-600" />
              <a :href="social.facebook" target="_blank" class="hover:text-blue-600 hover:underline">Facebook</a>
            </div>
            <div v-if="social?.linkedin" class="flex items-center gap-2">
              <svg class="h-4 w-4 shrink-0 text-blue-700 fill-current" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
              <a :href="social.linkedin" target="_blank" class="hover:text-blue-700 hover:underline">LinkedIn</a>
            </div>
          </div>
        </div>

        <!-- 4. Thông tin thêm (Metadata) -->
        <div v-if="establishedYear || benefits.length > 0" class="border-t border-gray-100 pt-5">
          <h3 class="font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <Sparkles class="h-4 w-4 text-blue-600" />
            Thông tin thêm
          </h3>
          <div v-if="establishedYear" class="flex items-center gap-2 text-sm text-gray-600 mb-3">
            <Building2 class="h-4 w-4 text-gray-400" />
            Năm thành lập: <strong>{{ establishedYear }}</strong>
          </div>
          <div v-if="benefits.length > 0">
            <p class="text-sm font-medium text-gray-700 mb-2 flex items-center gap-1.5">
              <Award class="h-4 w-4 text-orange-500" /> Phúc lợi nổi bật:
            </p>
            <div class="flex flex-wrap gap-2">
              <span
                v-for="(b, idx) in benefits"
                :key="idx"
                class="inline-flex items-center rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700 border border-teal-100"
              >
                {{ b }}
              </span>
            </div>
          </div>
        </div>

      </div>

    </template>
  </AdminModal>
</template>

