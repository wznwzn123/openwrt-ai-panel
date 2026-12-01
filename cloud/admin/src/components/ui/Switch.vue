<script setup lang="ts">
import { ref } from 'vue'
defineProps<{
  modelValue: boolean
  disabled?: boolean
  label?: string
}>()
const emit = defineEmits<{ (e: 'update:modelValue', value: boolean): void }>()
// #130 点一下圆钮压扁再弹回（样式 .switch.swa）
const root = ref<HTMLElement | null>(null)
function squash() {
  const el = root.value
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  el.classList.remove('swa'); void el.offsetWidth; el.classList.add('swa')
  window.setTimeout(() => el.classList.remove('swa'), 520)
}
</script>

<template>
  <label ref="root" :class="['switch', modelValue && 'is-on', disabled && 'is-disabled']">
    <input
      type="checkbox"
      role="switch"
      :checked="modelValue"
      :disabled="disabled"
      :aria-checked="modelValue"
      :aria-label="label ? undefined : '开关'"
      @change="squash(); emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
    <span class="switch-track"><span class="switch-knob" /></span>
    <span v-if="label">{{ label }}</span>
    <slot />
  </label>
</template>
