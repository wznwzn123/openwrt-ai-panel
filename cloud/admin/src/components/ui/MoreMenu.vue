<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'

/* 「更多」按钮 + 弹出的操作菜单（用户 11/30 12:05「按钮太多了美观一下，记得不要丢东西」）：
   常用的留在外面，其余的收进来；菜单贴着按钮弹出，放不下就往上弹；点外面、按 Esc 关；
   页面滚动时菜单跟着按钮走，按钮滚出屏幕才关（手机上点完按钮页面还会惯性滚一下，滚一下就关会点不到） */
export interface MoreItem { label: string; danger?: boolean; on: () => void }
const props = withDefaults(defineProps<{ items: MoreItem[]; label?: string }>(), { label: '更多' })
const btn = ref<HTMLElement | null>(null)
const pop = ref<HTMLElement | null>(null)
const open = ref(false)
const pos = ref<Record<string, string>>({})

async function toggle() {
  if (open.value) return close()
  open.value = true
  await nextTick()
  place(true)
  pop.value?.querySelector<HTMLElement>('.menu-item')?.focus({ preventScroll: true })
  document.addEventListener('pointerdown', onOutside, true)
  document.addEventListener('keydown', onKey)
  addEventListener('scroll', onScroll, true)
  addEventListener('resize', onScroll)
}
let up = false
function place(first = false) {
  const r = btn.value!.getBoundingClientRect(), h = pop.value?.offsetHeight || 0, w = pop.value?.offsetWidth || 200
  if (first) up = !(innerHeight - r.bottom >= h + 12 || r.top < h + 12)
  const left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8))
  pos.value = { left: left + 'px', top: (up ? r.top - h - 6 : r.bottom + 6) + 'px' }
}
function close(refocus = false) {
  open.value = false
  document.removeEventListener('pointerdown', onOutside, true)
  document.removeEventListener('keydown', onKey)
  removeEventListener('scroll', onScroll, true)
  removeEventListener('resize', onScroll)
  if (refocus) btn.value?.focus()
}
function onOutside(e: PointerEvent) {
  const t = e.target as Node
  if (btn.value?.contains(t) || pop.value?.contains(t)) return
  close()
}
function onScroll(e: Event) {
  if (pop.value?.contains(e.target as Node) || !btn.value) return
  const r = btn.value.getBoundingClientRect()
  if (r.bottom < 0 || r.top > innerHeight) return close()
  place()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') close(true)
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const items = Array.from(pop.value?.querySelectorAll<HTMLElement>('.menu-item') ?? [])
    const i = items.indexOf(document.activeElement as HTMLElement)
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
  }
}
function pick(it: MoreItem) { close(); it.on() }
onBeforeUnmount(() => close())
</script>

<template>
  <button ref="btn" type="button" class="btn btn-secondary m-pill btn-sm mm-btn" :aria-expanded="open" aria-haspopup="menu" @click="toggle">{{ props.label }}<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></button>
  <Teleport to="body">
    <div v-if="open" ref="pop" class="menu-pop m-float mm-pop" role="menu" :style="pos">
      <button v-for="it in props.items" :key="it.label" type="button" class="menu-item" :class="{ 'is-danger': it.danger }" role="menuitem" @click="pick(it)">{{ it.label }}</button>
    </div>
  </Teleport>
</template>

<style scoped>
.mm-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; }
.mm-pop { min-width: 168px; max-height: min(70vh, 420px); overflow-y: auto; }
</style>
