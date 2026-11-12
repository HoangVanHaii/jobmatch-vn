<script setup lang="ts">
/**
 * JobMarketMap — Bản đồ nhiệt thị trường việc làm Việt Nam (Choropleth SaaS).
 * 
 * Thiết kế chuẩn theo mẫu Visitors Dashboard (Bootstrap / AdminLTE):
 * - CHỈ DUY NHẤT BẢN ĐỒ VIỆT NAM trên nền biển xanh dịu mát (#edf6fd).
 * - TÔ MÀU CHOROPLETH:
 *   + Tỉnh thành 0 tin: Trắng tinh khiết (#ffffff) với viền xám nhạt sắc nét (#cbd5e1).
 *   + Tỉnh thành có tin: Đậm dần theo cấp độ xanh (Xanh nhạt #93c5fd -> Xanh đậm #1d4ed8).
 * - TƯƠNG TÁC RÊ CHUỘT: Rê vào tỉnh thành nào sẽ nổi bật (highlight) và hiện tooltip chi tiết.
 * - TOÀN VẸN CHỦ QUYỀN LÃNH THỔ:
 *   + Đất liền từ Hà Giang tới mũi Cà Mau.
 *   + Quần đảo Hoàng Sa (thuộc TP. Đà Nẵng) & Quần đảo Trường Sa (thuộc Tỉnh Khánh Hòa).
 *   + Đảo Phú Quốc (Kiên Giang), Côn Đảo (Bà Rịa–Vũng Tàu), Biển Đông.
 * - TỰ DO KÉO ZOOM (PAN & ZOOM):
 *   + Cuộn chuột zoom theo tâm con trỏ.
 *   + Kéo thả (Pan) không bị chặn góc — xem trọn vẹn mọi góc, kể cả hải đảo xa nhất.
 * - BẢNG THỐNG KÊ CHI TIẾT (Top tỉnh tuyển dụng) đồng bộ 2 chiều với bản đồ.
 */
import { ref, computed, onUnmounted } from 'vue';
import { useRouter } from 'vue-router';
import { VIETNAM_PROVINCES } from '@/constants/vietnamMapPaths';
import { Plus, Minus, Compass, MapPin, ExternalLink } from 'lucide-vue-next';

const router = useRouter();

// ============================================================================
// Dữ liệu tin tuyển dụng thực tế theo tỉnh thành
// ============================================================================
const activeRegions = [
  {
    id: 'hcm',
    name: 'TP. Hồ Chí Minh',
    jobsCount: 14,
    share: '61%',
    dotColor: '#1d4ed8', // Darkest blue
    badge: 'Rất cao',
    avgSalary: '18–35 tr/tháng',
    percentNum: 61,
  },
  {
    id: 'hanoi',
    name: 'Thủ đô Hà Nội',
    jobsCount: 6,
    share: '26%',
    dotColor: '#3b82f6', // Medium-dark blue
    badge: 'Cao',
    avgSalary: '16–32 tr/tháng',
    percentNum: 26,
  },
  {
    id: 'danang',
    name: 'TP. Đà Nẵng',
    jobsCount: 1,
    share: '4%',
    dotColor: '#60a5fa', // Medium blue
    badge: 'Trung bình',
    avgSalary: '12–25 tr/tháng',
    percentNum: 4,
  },
  {
    id: 'binhduong',
    name: 'Bình Dương',
    jobsCount: 1,
    share: '4%',
    dotColor: '#60a5fa', // Medium blue
    badge: 'Ổn định',
    avgSalary: '14–28 tr/tháng',
    percentNum: 4,
  },
  {
    id: 'haiphong',
    name: 'Hải Phòng',
    jobsCount: 1,
    share: '4%',
    dotColor: '#60a5fa', // Medium blue
    badge: 'Ổn định',
    avgSalary: '12–22 tr/tháng',
    percentNum: 4,
  },
];

const heatData = Object.fromEntries(activeRegions.map(r => [r.id, r]));

// Tọa độ tâm các tỉnh thành có tuyển dụng để đặt badge số lượng
const dotCenters: Record<string, { cx: number; cy: number }> = {
  hcm:       { cx: 236, cy: 684 },
  hanoi:     { cx: 182, cy: 135 },
  danang:    { cx: 309, cy: 403 },
  haiphong:  { cx: 240, cy: 144 },
  binhduong: { cx: 234, cy: 663 },
};

const dotR = (id: string) => {
  const n = heatData[id]?.jobsCount ?? 0;
  return n >= 10 ? 15 : n >= 5 ? 12 : 9;
};

// ============================================================================
// Logic màu sắc Choropleth: 0 tin = Trắng, có tin = Xanh đậm dần
// ============================================================================
const hoveredId = ref('');

const getFill = (id: string): string => {
  if (hoveredId.value === id) {
    const data = heatData[id];
    if (data && data.jobsCount > 0) {
      if (data.jobsCount >= 10) return '#1e40af';
      if (data.jobsCount >= 5)  return '#2563eb';
      return '#60a5fa';
    }
    return '#dbeafe'; // Xanh nhạt khi hover vào tỉnh 0 tin
  }

  const data = heatData[id];
  if (!data || data.jobsCount === 0) {
    // Chỗ nào không có thì cho trắng luôn
    return '#ffffff';
  }

  // Nào có thì đậm dần
  if (data.jobsCount >= 10) return '#1d4ed8'; // Rất cao (TP.HCM: 14 tin)
  if (data.jobsCount >= 5)  return '#3b82f6'; // Cao (Hà Nội: 6 tin)
  if (data.jobsCount >= 2)  return '#60a5fa'; // Trung bình
  return '#93c5fd';                          // 1 tin (Đà Nẵng, Bình Dương, Hải Phòng)
};

const getStroke = (id: string): string => {
  if (hoveredId.value === id) {
    return '#0f172a'; // Viền đen than tương phản mạnh khi rê chuột
  }
  const data = heatData[id];
  if (data && data.jobsCount > 0) {
    if (data.jobsCount >= 10) return '#172554';
    if (data.jobsCount >= 5)  return '#1e40af';
    return '#3b82f6';
  }
  // Viền các tỉnh 0 tin: xám nhạt sắc nét
  return '#cbd5e1';
};

const getStrokeWidth = (id: string): number => {
  if (hoveredId.value === id) return 1.8;
  const data = heatData[id];
  if (data && data.jobsCount > 0) return 1.1;
  return 0.75;
};

// ============================================================================
// ViewBox toàn cảnh Việt Nam (Bao trọn vẹn đất liền & 2 quần đảo Hoàng Sa, Trường Sa)
// ============================================================================
// Toàn bộ tọa độ: X từ 0 đến 811, Y từ 0 đến 871
const DEFAULT_VB = { x: -30, y: -20, w: 860, h: 910 };
const MIN_W = 70;   // Phóng to cận cảnh tối đa
const MAX_W = 1000; // Thu nhỏ toàn cảnh
const ASPECT = 910 / 860; // ~ 1.058

const vb = ref({ ...DEFAULT_VB });
const vbStr = computed(() => `${vb.value.x} ${vb.value.y} ${vb.value.w} ${vb.value.h}`);

// Giới hạn biên độ kéo tự do, đảm bảo kéo ra mọi góc không bao giờ bị kẹt
const clampViewBox = () => {
  const minX = -120;
  const maxX = Math.max(minX, 880 - vb.value.w + 100);
  const minY = -100;
  const maxY = Math.max(minY, 940 - vb.value.h + 100);
  vb.value.x = Math.max(minX, Math.min(maxX, vb.value.x));
  vb.value.y = Math.max(minY, Math.min(maxY, vb.value.y));
};

const resetView = () => {
  vb.value = { ...DEFAULT_VB };
};

// Cuộn chuột zoom mượt mà theo tâm con trỏ
const mapContainerRef = ref<HTMLDivElement | null>(null);

const handleWheel = (evt: WheelEvent) => {
  evt.preventDefault();
  const container = mapContainerRef.value;
  if (!container) return;
  const rect = container.getBoundingClientRect();

  const mx = vb.value.x + ((evt.clientX - rect.left) / rect.width) * vb.value.w;
  const my = vb.value.y + ((evt.clientY - rect.top) / rect.height) * vb.value.h;

  const factor = evt.deltaY > 0 ? 1.15 : 0.85;
  const newW = Math.max(MIN_W, Math.min(MAX_W, vb.value.w * factor));
  const newH = newW * ASPECT;

  vb.value.x = mx - (mx - vb.value.x) * (newW / vb.value.w);
  vb.value.y = my - (my - vb.value.y) * (newH / vb.value.h);
  vb.value.w = newW;
  vb.value.h = newH;

  clampViewBox();
};

const zoomInBtn = () => {
  const { x, y, w } = vb.value;
  const newW = Math.max(MIN_W, w * 0.78);
  const newH = newW * ASPECT;
  vb.value.x = x + (w - newW) / 2;
  vb.value.y = y + (vb.value.h - newH) / 2;
  vb.value.w = newW;
  vb.value.h = newH;
  clampViewBox();
};

const zoomOutBtn = () => {
  const { x, y, w } = vb.value;
  const newW = Math.min(MAX_W, w / 0.78);
  const newH = newW * ASPECT;
  vb.value.x = x - (newW - w) / 2;
  vb.value.y = y - (newH - vb.value.h) / 2;
  vb.value.w = newW;
  vb.value.h = newH;
  clampViewBox();
};

// Kéo thả bản đồ bằng chuột (Bàn tay nắm khi kéo, mở khi rê)
const dragging = ref(false);
const dragMoved = ref(false);
const dragStart = { x: 0, y: 0 };
let svgSize = { width: 1, height: 1 };

const onMousedown = (e: MouseEvent) => {
  if (e.button !== 0) return;
  dragging.value = true;
  dragMoved.value = false;
  dragStart.x = e.clientX;
  dragStart.y = e.clientY;
  const container = mapContainerRef.value;
  if (container) {
    const rect = container.getBoundingClientRect();
    svgSize = { width: rect.width || 1, height: rect.height || 1 };
  }
  window.addEventListener('mousemove', onWindowMousemove);
  window.addEventListener('mouseup', onWindowMouseup);
};

const onWindowMousemove = (e: MouseEvent) => {
  if (!dragging.value) return;
  const dxScreen = e.clientX - dragStart.x;
  const dyScreen = e.clientY - dragStart.y;
  if (Math.abs(dxScreen) > 4 || Math.abs(dyScreen) > 4) {
    dragMoved.value = true;
    tooltip.value.show = false; // Ẩn tooltip khi đang kéo
  }
  const dx = (dxScreen / svgSize.width) * vb.value.w;
  const dy = (dyScreen / svgSize.height) * vb.value.h;
  dragStart.x = e.clientX;
  dragStart.y = e.clientY;
  vb.value.x -= dx;
  vb.value.y -= dy;
  clampViewBox();
};

const onWindowMouseup = () => {
  dragging.value = false;
  window.removeEventListener('mousemove', onWindowMousemove);
  window.removeEventListener('mouseup', onWindowMouseup);
};

onUnmounted(() => {
  window.removeEventListener('mousemove', onWindowMousemove);
  window.removeEventListener('mouseup', onWindowMouseup);
});

// ============================================================================
// Tooltip & Hover tỉnh (Rê chuột hiện thông tin)
// ============================================================================
interface TooltipState {
  show: boolean;
  id: string;
  name: string;
  x: number;
  y: number;
}
const tooltip = ref<TooltipState>({ show: false, id: '', name: '', x: 0, y: 0 });

const getDisplayProvinceName = (id: string, rawName: string): string => {
  if (id === 'hoangsa') return 'Quần đảo Hoàng Sa (TP. Đà Nẵng)';
  if (id === 'truongsa') return 'Quần đảo Trường Sa (T. Khánh Hòa)';
  return heatData[id]?.name ?? rawName;
};

const onProvEnter = (id: string, name: string, evt: MouseEvent) => {
  if (dragging.value) return;
  hoveredId.value = id;
  const container = mapContainerRef.value;
  if (!container) return;
  const rect = container.getBoundingClientRect();
  const relX = evt.clientX - rect.left;
  const relY = evt.clientY - rect.top;

  tooltip.value = {
    show: true,
    id,
    name: getDisplayProvinceName(id, name),
    x: relX > rect.width - 200 ? relX - 195 : relX + 12,
    y: relY > rect.height - 100 ? relY - 95 : relY - 10,
  };
};

const onProvMove = (evt: MouseEvent) => {
  if (!tooltip.value.show || dragging.value) return;
  const container = mapContainerRef.value;
  if (!container) return;
  const rect = container.getBoundingClientRect();
  const relX = evt.clientX - rect.left;
  const relY = evt.clientY - rect.top;

  tooltip.value.x = relX > rect.width - 200 ? relX - 195 : relX + 12;
  tooltip.value.y = relY > rect.height - 100 ? relY - 95 : relY - 10;
};

const onProvLeave = () => {
  tooltip.value.show = false;
  hoveredId.value = '';
};

const onProvClick = (id: string) => {
  if (dragMoved.value) return;
  const data = heatData[id];
  if (data) {
    router.push({ path: '/admin/jobs', query: { location: data.name } });
  } else {
    router.push('/admin/jobs');
  }
};

const onRowClick = (r: (typeof activeRegions)[0]) => {
  router.push({ path: '/admin/jobs', query: { location: r.name } });
};

const navigateToJobs = () => {
  router.push('/admin/jobs');
};
</script>

<template>
  <div class="anim-card flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
    <div>
      <!-- Header thẻ widget theo chuẩn SaaS template -->
      <div class="flex items-start justify-between gap-2 mb-4">
        <div class="flex items-center gap-2.5">
          <span class="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1d4ed8]">
            <MapPin class="h-4 w-4" />
          </span>
          <div>
            <h2 class="text-sm sm:text-base font-semibold text-[#0b1533]">Thị trường Việc làm theo Tỉnh thành</h2>
            <p class="text-xs text-[#64748b]">Bản đồ phân bổ mật độ tuyển dụng toàn vẹn lãnh thổ Việt Nam</p>
          </div>
        </div>

        <button
          type="button"
          class="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#2a78d6] transition hover:bg-blue-50 hover:border-blue-200"
          @click="navigateToJobs"
        >
          Xem tất cả tin
        </button>
      </div>

      <!-- Bố cục: Bản đồ bên trái + Bảng số liệu chi tiết bên phải -->
      <div class="flex flex-col lg:flex-row gap-5 items-stretch">
        
        <!-- ================================================================== -->
        <!-- 1. KHUNG BẢN ĐỒ VIỆT NAM (CHOROPLETH VECTOR)                        -->
        <!-- ================================================================== -->
        <div class="flex justify-center shrink-0">
          <div
            ref="mapContainerRef"
            class="relative w-full sm:w-[330px] lg:w-[340px] xl:w-[360px] h-[490px] overflow-hidden rounded-2xl border border-blue-200/80 bg-[#edf6fd] shadow-inner select-none"
            :style="{ cursor: dragging ? 'grabbing' : 'grab' }"
            @wheel.prevent="handleWheel"
            @mousedown="onMousedown"
          >
            <!-- SVG bản đồ Việt Nam nguyên bản -->
            <svg
              :viewBox="vbStr"
              xmlns="http://www.w3.org/2000/svg"
              class="h-full w-full block pointer-events-auto"
            >
              <!-- Nền biển xanh thanh lịch (#edf6fd) -->
              <rect x="-800" y="-500" width="2600" height="2500" fill="#edf6fd" />

              <!-- Nhãn chữ các vùng biển Việt Nam -->
              <text x="280" y="150" font-size="11" font-weight="700" fill="#0284c7" opacity="0.6" letter-spacing="3" text-anchor="middle" class="pointer-events-none select-none">VỊNH BẮC BỘ</text>
              <text x="440" y="380" font-size="17" font-weight="800" fill="#0284c7" opacity="0.55" letter-spacing="6" text-anchor="middle" class="pointer-events-none select-none">BIỂN ĐÔNG</text>
              <text x="90" y="810" font-size="10" font-weight="700" fill="#0284c7" opacity="0.55" letter-spacing="2" text-anchor="middle" class="pointer-events-none select-none">VỊNH THÁI LAN</text>

              <!-- Nhãn Đảo Phú Quốc & Côn Đảo -->
              <text x="95" y="745" font-size="8.5" font-weight="700" fill="#0369a1" opacity="0.8" text-anchor="middle" class="pointer-events-none select-none">Đ. Phú Quốc</text>
              <text x="245" y="805" font-size="8.5" font-weight="700" fill="#0369a1" opacity="0.8" text-anchor="middle" class="pointer-events-none select-none">Côn Đảo</text>

              <!-- 63 Tỉnh thành + 2 Quần đảo Hoàng Sa, Trường Sa (Choropleth: 0 tin = Trắng, có tin = Xanh đậm dần) -->
              <g id="vietnam-provinces">
                <path
                  v-for="p in VIETNAM_PROVINCES"
                  :key="`vn-${p.id}`"
                  :d="p.d"
                  :fill="getFill(p.id)"
                  :stroke="getStroke(p.id)"
                  :stroke-width="getStrokeWidth(p.id)"
                  class="transition-colors duration-150"
                  style="cursor: pointer"
                  @mouseenter="onProvEnter(p.id, p.name, $event)"
                  @mousemove="onProvMove"
                  @mouseleave="onProvLeave"
                  @click="onProvClick(p.id)"
                />
              </g>

              <!-- Nhãn chỉ dẫn cụm Quần đảo Hoàng Sa & Trường Sa -->
              <g class="pointer-events-none select-none">
                <!-- Hoàng Sa -->
                <text x="574" y="445" font-size="9" font-weight="700" fill="#0369a1" text-anchor="middle">QUẦN ĐẢO HOÀNG SA</text>
                <text x="574" y="456" font-size="7.5" font-weight="600" fill="#0284c7" text-anchor="middle">(TP. Đà Nẵng)</text>

                <!-- Trường Sa -->
                <text x="600" y="795" font-size="9" font-weight="700" fill="#0369a1" text-anchor="middle">QUẦN ĐẢO TRƯỜNG SA</text>
                <text x="600" y="806" font-size="7.5" font-weight="600" fill="#0284c7" text-anchor="middle">(Tỉnh Khánh Hòa)</text>
              </g>

              <!-- Badge số lượng tin đăng tại các điểm nóng việc làm -->
              <g v-for="(c, id) in dotCenters" :key="`dot-${id}`">
                <!-- Vòng sóng tỏa -->
                <circle
                  :cx="c.cx"
                  :cy="c.cy"
                  :r="dotR(id as string) + 6"
                  :fill="heatData[id as string]?.dotColor"
                  opacity="0.25"
                  class="animate-ping-slow pointer-events-none"
                />
                <!-- Vòng tròn chính -->
                <circle
                  :cx="c.cx"
                  :cy="c.cy"
                  :r="dotR(id as string)"
                  :fill="heatData[id as string]?.dotColor"
                  stroke="#ffffff"
                  stroke-width="2"
                  style="cursor: pointer"
                  @mouseenter="onProvEnter(id as string, heatData[id as string]?.name, $event)"
                  @mousemove="onProvMove"
                  @mouseleave="onProvLeave"
                  @click="onProvClick(id as string)"
                />
                <!-- Số lượng tin -->
                <text
                  :x="c.cx"
                  :y="c.cy + 1"
                  text-anchor="middle"
                  dominant-baseline="middle"
                  :font-size="(heatData[id as string]?.jobsCount ?? 0) >= 10 ? 9 : 8"
                  font-weight="800"
                  fill="#ffffff"
                  class="pointer-events-none select-none"
                >
                  {{ heatData[id as string]?.jobsCount }}
                </text>
              </g>
            </svg>

            <!-- Tooltip nổi bật chi tiết tỉnh thành -->
            <Transition name="tt">
              <div
                v-if="tooltip.show"
                class="pointer-events-none absolute z-20 min-w-[170px] max-w-[220px] rounded-xl border border-slate-700 bg-slate-900/95 p-3 text-xs shadow-2xl backdrop-blur-md"
                :style="{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }"
              >
                <div class="mb-1.5 flex items-center gap-1.5 border-b border-white/10 pb-1.5">
                  <span
                    class="h-2.5 w-2.5 rounded-full shrink-0"
                    :style="{
                      background: heatData[tooltip.id]?.dotColor ??
                        (tooltip.id === 'hoangsa' || tooltip.id === 'truongsa' ? '#0284c7' : '#cbd5e1')
                    }"
                  ></span>
                  <span class="font-bold text-white truncate">{{ tooltip.name }}</span>
                  <span
                    v-if="heatData[tooltip.id]"
                    class="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold bg-blue-500/20 text-blue-300"
                  >
                    {{ heatData[tooltip.id].badge }}
                  </span>
                </div>

                <!-- Tỉnh thành có tin đăng -->
                <template v-if="heatData[tooltip.id]">
                  <div class="space-y-1 text-[11px]">
                    <div class="flex justify-between gap-2">
                      <span class="text-slate-400">Tuyển dụng:</span>
                      <strong class="text-white">{{ heatData[tooltip.id].jobsCount }} tin ({{ heatData[tooltip.id].share }})</strong>
                    </div>
                    <div class="flex justify-between gap-2">
                      <span class="text-slate-400">Lương TB:</span>
                      <span class="text-blue-300 font-semibold">{{ heatData[tooltip.id].avgSalary }}</span>
                    </div>
                  </div>
                </template>
                <!-- Quần đảo thiêng liêng -->
                <template v-else-if="tooltip.id === 'hoangsa' || tooltip.id === 'truongsa'">
                  <div class="space-y-0.5 text-[10px] text-sky-200">
                    <p class="font-semibold text-white">Chủ quyền thiêng liêng của Việt Nam</p>
                    <p class="text-slate-400 italic">Vùng biển & thềm lục địa toàn vẹn</p>
                  </div>
                </template>
                <!-- Tỉnh thành 0 tin -->
                <template v-else>
                  <div class="space-y-0.5 text-[10px]">
                    <p class="text-slate-300">Chưa có tin tuyển dụng (0 tin)</p>
                    <p class="text-slate-500 italic">Thị trường mở rộng tiềm năng</p>
                  </div>
                </template>
              </div>
            </Transition>

            <!-- Badge TP. HCM dẫn đầu (Góc trên bên trái) -->
            <div class="absolute left-2.5 top-2.5 z-10 flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white/95 px-2.5 py-1 text-[10px] font-semibold text-[#0b1533] shadow-sm backdrop-blur-sm pointer-events-none select-none">
              <span class="h-2 w-2 rounded-full bg-[#1d4ed8] animate-pulse"></span>
              TP. HCM dẫn đầu (61%) · 14 tin
            </div>

            <!-- Nút điều khiển Zoom góc dưới bên phải -->
            <div class="absolute bottom-2.5 right-2.5 z-10 flex flex-col gap-1">
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-[#64748b] shadow transition hover:bg-slate-50 hover:text-[#0b1533]"
                title="Phóng to"
                @click.stop="zoomInBtn"
              >
                <Plus class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-[#64748b] shadow transition hover:bg-slate-50 hover:text-[#0b1533]"
                title="Thu nhỏ"
                @click.stop="zoomOutBtn"
              >
                <Minus class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                class="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white/95 text-[#64748b] shadow transition hover:bg-slate-50 hover:text-[#0b1533]"
                title="Về toàn cảnh chuẩn"
                @click.stop="resetView"
              >
                <Compass class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        <!-- ================================================================== -->
        <!-- 2. BẢNG THỐNG KÊ CHI TIẾT THỊ TRƯỜNG (CHUẨN BOOTSTRAP DASHBOARD)   -->
        <!-- ================================================================== -->
        <div class="flex-1 min-w-0 flex flex-col justify-between py-0.5">
          <div>
            <!-- Tiêu đề bảng -->
            <div class="flex items-center justify-between border-b border-slate-100 pb-2.5 mb-2.5">
              <span class="text-xs font-bold text-[#0b1533] uppercase tracking-wide">
                Top Tỉnh thành tuyển dụng
              </span>
              <span class="text-[11px] text-[#64748b]">
                Tổng cộng: <strong class="text-[#0b1533]">23 tin đăng</strong>
              </span>
            </div>

            <!-- Tiêu đề các cột chuẩn Bootstrap Table -->
            <div class="grid grid-cols-12 gap-2 pb-1.5 px-2 text-[10px] font-semibold text-[#94a3b8] uppercase tracking-wider">
              <div class="col-span-4">Tỉnh / Thành phố</div>
              <div class="col-span-3 text-center">Mật độ</div>
              <div class="col-span-2 text-right">Số tin</div>
              <div class="col-span-3 text-right">Lương TB</div>
            </div>

            <!-- Danh sách các tỉnh có tuyển dụng -->
            <div class="space-y-1.5">
              <div
                v-for="r in activeRegions"
                :key="r.id"
                class="group grid grid-cols-12 gap-2 items-center p-2 rounded-xl border border-slate-100 transition cursor-pointer"
                :class="[
                  hoveredId === r.id ? 'bg-blue-50/80 border-blue-300 shadow-sm' : 'bg-slate-50/50 hover:bg-white hover:border-blue-200'
                ]"
                @mouseenter="hoveredId = r.id"
                @mouseleave="hoveredId = ''"
                @click="onRowClick(r)"
              >
                <!-- Tên tỉnh -->
                <div class="col-span-4 flex items-center gap-2 min-w-0">
                  <span
                    class="h-2.5 w-2.5 rounded-full shrink-0"
                    :style="{ background: r.dotColor }"
                  ></span>
                  <p class="text-xs font-semibold text-[#0b1533] group-hover:text-[#2a78d6] transition-colors truncate">
                    {{ r.name }}
                  </p>
                </div>

                <!-- Thanh biểu đồ tiến trình mini (Mật độ) -->
                <div class="col-span-3 flex items-center justify-center px-1">
                  <div class="w-full bg-slate-200/70 h-2 rounded-full overflow-hidden">
                    <div
                      class="h-full rounded-full transition-all duration-300"
                      :style="{
                        width: `${r.percentNum}%`,
                        background: r.dotColor
                      }"
                    ></div>
                  </div>
                </div>

                <!-- Số tin & Tỷ lệ -->
                <div class="col-span-2 text-right tabular-nums">
                  <span class="text-xs font-bold text-[#0b1533]">{{ r.jobsCount }}</span>
                  <span class="text-[10px] text-[#8298b8] block">{{ r.share }}</span>
                </div>

                <!-- Lương TB -->
                <div class="col-span-3 text-right">
                  <span class="text-[11px] font-semibold text-[#2a78d6] truncate block">
                    {{ r.avgSalary }}
                  </span>
                </div>
              </div>
            </div>

            <!-- Khung bảo đảm toàn vẹn chủ quyền lãnh thổ biển đảo -->
            <div class="mt-3.5 rounded-xl border border-sky-100 bg-sky-50/70 p-2.5 text-xs text-sky-900">
              <div class="flex items-center justify-between mb-1.5">
                <span class="font-bold text-[11px] text-sky-950 flex items-center gap-1.5">
                  <MapPin class="h-3.5 w-3.5 text-sky-600" /> Toàn vẹn Lãnh thổ & Biển đảo Việt Nam
                </span>
                <span class="rounded-full bg-sky-100 px-2 py-0.5 text-[9px] font-bold text-sky-800">
                  Chuẩn 63 Tỉnh Thành
                </span>
              </div>
              <div class="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-sky-800 font-medium">
                <p class="truncate">• Quần đảo Hoàng Sa (TP. Đà Nẵng)</p>
                <p class="truncate">• Quần đảo Trường Sa (T. Khánh Hòa)</p>
                <p class="truncate">• Đảo Phú Quốc (Tỉnh Kiên Giang)</p>
                <p class="truncate">• Côn Đảo (Tỉnh Bà Rịa–Vũng Tàu)</p>
              </div>
            </div>
          </div>

          <!-- Legend màu sắc Choropleth -->
          <div class="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div class="flex items-center gap-2.5 text-[#64748b]">
              <span class="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Mật độ:</span>
              <span class="flex items-center gap-1">
                <span class="h-2.5 w-2.5 rounded-sm border border-slate-300 bg-white"></span> 0 tin
              </span>
              <span class="flex items-center gap-1">
                <span class="h-2.5 w-2.5 rounded-sm bg-[#93c5fd]"></span> 1–5
              </span>
              <span class="flex items-center gap-1">
                <span class="h-2.5 w-2.5 rounded-sm bg-[#3b82f6]"></span> 6–9
              </span>
              <span class="flex items-center gap-1">
                <span class="h-2.5 w-2.5 rounded-sm bg-[#1d4ed8]"></span> ≥ 10 tin
              </span>
            </div>

            <button
              type="button"
              class="inline-flex items-center gap-1 font-semibold text-[#2a78d6] hover:underline"
              @click="navigateToJobs"
            >
              Danh sách tin <ExternalLink class="h-3 w-3" />
            </button>
          </div>

          <!-- Các nút thao tác nhanh (Chuẩn mẫu Bootstrap: View All & Reset) -->
          <div class="mt-3 flex items-center gap-2">
            <button
              type="button"
              class="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2a78d6] px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.98]"
              @click="navigateToJobs"
            >
              <ExternalLink class="h-3.5 w-3.5" />
              Xem danh sách việc làm
            </button>
            <button
              type="button"
              class="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#0b1533] transition hover:bg-slate-100"
              title="Đặt lại bản đồ về góc nhìn chuẩn"
              @click="resetView"
            >
              <Compass class="h-3.5 w-3.5 text-slate-500" />
              Về toàn cảnh
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Hướng dẫn tương tác bàn tay & zoom -->
    <div class="mt-4 border-t border-slate-100 pt-3 flex items-center justify-between text-xs text-[#8298b8]">
      <span class="flex items-center gap-1.5">
        <Compass class="h-3.5 w-3.5 text-[#2a78d6]" />
        Bàn tay kéo thả tự do · Cuộn chuột zoom theo tâm con trỏ · Rê vào tỉnh để xem chi tiết
      </span>
      <span class="text-[#2a78d6] font-medium hidden sm:inline">Bản đồ hành chính số hóa 63 tỉnh thành</span>
    </div>
  </div>
</template>

<style scoped>
@keyframes fadeSlideUp {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}
.anim-card { animation: fadeSlideUp 0.5s cubic-bezier(0.16, 1, 0.3, 1) both; }

@keyframes pingSlow {
  0%   { transform: scale(1);   opacity: 0.5; }
  70%  { transform: scale(1.7); opacity: 0; }
  100% { transform: scale(1.7); opacity: 0; }
}
.animate-ping-slow { animation: pingSlow 2.4s cubic-bezier(0, 0, 0.2, 1) infinite; }

/* Tooltip Transition */
.tt-enter-active { transition: opacity 0.1s ease, transform 0.1s ease; }
.tt-leave-active { transition: opacity 0.08s ease; }
.tt-enter-from   { opacity: 0; transform: translateY(3px); }
.tt-leave-to     { opacity: 0; }
</style>
