<script setup>
import { computed, ref, onMounted } from 'vue';
/** Smooth animated line/area chart. series: [{values: number[], color, label}] */
const props = defineProps({ series: Array, labels: Array, height: { type: Number, default: 180 }, format: { type: Function, default: (v) => Math.round(v).toLocaleString() }, zero: { type: Boolean, default: true }, dots: Boolean });
const uid = Math.random().toString(36).slice(2, 8);
const W = 600;
const H = computed(() => props.height);
const vals = computed(() => props.series.flatMap((s) => s.values.filter((v) => v != null)));
// zero=false zooms the y axis onto the data (e.g. body weight), with a little padding.
const min = computed(() => {
  if (props.zero || !vals.value.length) return 0;
  const lo = Math.min(...vals.value), hi = Math.max(...vals.value);
  return lo - Math.max(1, (hi - lo) * 0.25);
});
const max = computed(() => {
  const hi = Math.max(1, ...vals.value);
  if (props.zero) return hi * 1.1;
  const lo = Math.min(...vals.value);
  return hi + Math.max(1, (hi - lo) * 0.25);
});
const n = computed(() => props.labels?.length || props.series[0]?.values.length || 0);
const x = (i) => (n.value <= 1 ? W / 2 : (i / (n.value - 1)) * W);
const y = (v) => H.value - 8 - ((v - min.value) / (max.value - min.value || 1)) * (H.value - 20);
function path(values) {
  const pts = values.map((v, i) => [x(i), y(v ?? min.value)]);
  if (!pts.length) return '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
}
const drawn = ref(false);
onMounted(() => requestAnimationFrame(() => setTimeout(() => (drawn.value = true), 80)));
const hover = ref(null);
const svg = ref(null);
function onMove(e) {
  const r = svg.value.getBoundingClientRect();
  const i = Math.round(((e.clientX - r.left) / r.width) * (n.value - 1));
  hover.value = Math.max(0, Math.min(n.value - 1, i));
}
</script>
<template>
  <div class="line-wrap">
    <svg ref="svg" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" :style="{ height: H + 'px' }" @mousemove="onMove" @mouseleave="hover = null">
      <defs>
        <linearGradient v-for="(s, si) in series" :key="si" :id="`lg${uid}${si}`" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" :stop-color="s.color" stop-opacity="0.28" />
          <stop offset="1" :stop-color="s.color" stop-opacity="0" />
        </linearGradient>
      </defs>
      <g v-for="(s, si) in series" :key="si">
        <path :d="`${path(s.values)} L${W},${H} L0,${H} Z`" :fill="`url(#lg${uid}${si})`" class="area" :class="{ drawn }" />
        <path :d="path(s.values)" fill="none" :stroke="s.color" stroke-width="2.5" stroke-linecap="round" vector-effect="non-scaling-stroke" class="line" :class="{ drawn }" pathLength="1" />
      </g>
      <line v-if="hover !== null" :x1="x(hover)" :x2="x(hover)" y1="0" :y2="H" stroke="var(--border-strong)" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" />
    </svg>
    <!-- HTML dots stay round even though the SVG stretches horizontally -->
    <template v-if="dots"><template v-for="(s, si) in series" :key="'d' + si"><span v-for="(v, i) in s.values" v-show="v != null" :key="i" class="pt" :class="{ drawn }" :style="{ left: (x(i) / W) * 100 + '%', top: y(v ?? 0) + 'px', background: s.color }"></span></template></template>
    <div v-if="hover !== null" class="tip" :style="{ left: (x(hover) / W) * 100 + '%' }">
      <div class="tiny faint">{{ labels?.[hover] }}</div>
      <div v-for="s in series" :key="s.label" class="row tiny bold"><span class="sw" :style="{ background: s.color }"></span>{{ s.label }}: {{ s.values[hover] == null ? '—' : format(s.values[hover]) }}</div>
    </div>
  </div>
</template>
<style scoped>
.line-wrap { position: relative; }
svg { width: 100%; display: block; overflow: visible; }
.line { stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset 1.6s var(--ease-out); }
.line.drawn { stroke-dashoffset: 0; }
.area { opacity: 0; transition: opacity 1s ease 0.6s; }
.area.drawn { opacity: 1; }
.pt { position: absolute; width: 7px; height: 7px; margin: -3.5px 0 0 -3.5px; border-radius: 50%; border: 1.5px solid var(--surface); box-sizing: content-box; opacity: 0; transition: opacity 0.6s ease 1s; pointer-events: none; }
.pt.drawn { opacity: 1; }
.tip { position: absolute; top: -6px; transform: translate(-50%, -100%); background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow); border-radius: 10px; padding: 6px 10px; pointer-events: none; white-space: nowrap; z-index: 3; }
.sw { width: 8px; height: 8px; border-radius: 50%; }
.row { gap: 6px; }
</style>
