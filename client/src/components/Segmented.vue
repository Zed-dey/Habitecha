<script setup>
import { ref, watch, onMounted, nextTick } from 'vue';
const props = defineProps({ modelValue: [String, Number], options: Array }); // [{value,label}]
const emit = defineEmits(['update:modelValue']);
const root = ref(null);
const pill = ref({ left: 4, width: 0 });
async function place() {
  await nextTick();
  const el = root.value?.querySelector('button.active');
  if (el) pill.value = { left: el.offsetLeft, width: el.offsetWidth };
}
watch(() => props.modelValue, place);
onMounted(() => { place(); setTimeout(place, 300); });
</script>
<template>
  <div class="segmented" ref="root">
    <span class="pill" :style="{ left: pill.left + 'px', width: pill.width + 'px' }"></span>
    <button v-for="o in options" :key="o.value" :class="{ active: o.value === modelValue }" @click="emit('update:modelValue', o.value)">{{ o.label }}</button>
  </div>
</template>
