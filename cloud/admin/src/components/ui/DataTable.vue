<script setup lang="ts" generic="Row extends Record<string, any>">
import { computed, nextTick, onBeforeUpdate, onUpdated, ref, watch } from 'vue'
import Icon from '@/components/Icon.vue'
import Checkbox from './Checkbox.vue'
import HScroll from './HScroll.vue'
import EmptyState from './EmptyState.vue'
import { prefersReducedMotion, revealRows } from '@/composables/motion'

export interface Column {
  key: string
  title: string
  width?: number
  minWidth?: number
  align?: 'left' | 'center' | 'right'
  className?: string
}

const props = withDefaults(defineProps<{
  columns: Column[]
  data: Row[]
  rowKey?: string
  selectable?: boolean
  selected?: (string | number)[]
  loading?: boolean
  emptyText?: string
  /** 树形表格：按 children 展开，首列带缩进与展开按钮 */
  tree?: boolean
  /** 树形表格默认展开到第几层（0 = 全部收起） */
  expandDepth?: number
  minWidth?: number
}>(), {
  rowKey: 'id',
  selected: () => [],
  emptyText: '暂无数据',
  expandDepth: 1,
})

const emit = defineEmits<{
  (e: 'update:selected', value: (string | number)[]): void
  (e: 'row-click', row: Row): void
}>()

const body = ref<HTMLElement | null>(null)
const expanded = ref(new Set<string | number>())

interface FlatRow { row: Row; depth: number; hasChildren: boolean }

const flatRows = computed<FlatRow[]>(() => {
  if (!props.tree) return props.data.map(row => ({ row, depth: 0, hasChildren: false }))
  const list: FlatRow[] = []
  const walk = (rows: Row[], depth: number) => rows.forEach(row => {
    const children = (row.children ?? []) as Row[]
    list.push({ row, depth, hasChildren: children.length > 0 })
    if (children.length && expanded.value.has(row[props.rowKey])) walk(children, depth + 1)
  })
  walk(props.data, 0)
  return list
})

const keys = computed(() => flatRows.value.map(item => item.row[props.rowKey]))
const allChecked = computed(() => keys.value.length > 0 && keys.value.every(k => props.selected.includes(k)))
const someChecked = computed(() => !allChecked.value && keys.value.some(k => props.selected.includes(k)))
const colspan = computed(() => props.columns.length + (props.selectable ? 1 : 0))

function toggleAll() {
  emit('update:selected', allChecked.value ? [] : [...keys.value])
}

function toggleRow(key: string | number) {
  emit('update:selected', props.selected.includes(key)
    ? props.selected.filter(k => k !== key)
    : [...props.selected, key])
}

function toggleExpand(key: string | number) {
  const next = new Set(expanded.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expanded.value = next
}

function collectKeys(rows: Row[], depthLimit: number, depth = 0, acc = new Set<string | number>()) {
  rows.forEach(row => {
    const children = (row.children ?? []) as Row[]
    if (children.length && depth < depthLimit) {
      acc.add(row[props.rowKey])
      collectKeys(children, depthLimit, depth + 1, acc)
    }
  })
  return acc
}

function expandAll() { expanded.value = collectKeys(props.data, Infinity) }
function collapseAll() { expanded.value = new Set() }

let initialized = false
let lastSignature = ''
watch(() => props.data, (rows) => {
  if (props.tree && !initialized && rows.length) {
    expanded.value = collectKeys(rows, props.expandDepth)
    initialized = true
  }
  // 第一次有数据才按阅读序显现；后来换数据走下面的 FLIP（12/02：留下的行滑过去、新行淡入、没了的行压在下面淡出）
  const signature = rows.map(row => row[props.rowKey]).join(',')
  if (signature === lastSignature) return
  const first = !lastSignature
  lastSignature = signature
  if (first) nextTick(() => { if (body.value) revealRows(body.value.querySelectorAll('tr.data-row')) })
}, { immediate: true })

function cellStyle(col: Column) {
  return {
    width: col.width ? `${col.width}px` : undefined,
    minWidth: col.minWidth ? `${col.minWidth}px` : undefined,
    textAlign: col.align,
  }
}

defineExpose({ expandAll, collapseAll })

/* 12/02 表格数据变了的过渡（用户勾的，照面板 design/motion-1202 的最低标准）：
   留下的行从旧位置滑到新位置（0.4 秒）、变了的格子新内容从下面 5 像素淡入、新行淡入（每行隔 25 毫秒）、
   没了的行复制成一行的小表格放回原来的位置，压在下面淡出；滑动的行临时铺上底色，不叠字 */
type Snap = { top: number; left: number; width: number; cells: string[]; el: HTMLTableRowElement; widths: number[] }
let snap: Map<string, Snap> | null = null
const EZ = 'cubic-bezier(.2,.7,.3,1)'
function solidBg(el: HTMLElement | null): string {
  for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && c !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(c)) return c }
  return ''
}
onBeforeUpdate(() => {
  snap = null
  const b = body.value
  if (!b || prefersReducedMotion() || document.hidden || !b.isConnected || !lastSignature) return
  const m = new Map<string, Snap>()
  b.querySelectorAll<HTMLTableRowElement>('tr.data-row[data-k]').forEach((tr) => {
    const r = tr.getBoundingClientRect()
    m.set(tr.dataset.k as string, { top: r.top, left: r.left, width: r.width, cells: [...tr.cells].map(c => c.textContent || ''), el: tr.cloneNode(true) as HTMLTableRowElement, widths: [...tr.cells].map(c => c.getBoundingClientRect().width) })
  })
  snap = m.size ? m : null
})
onUpdated(() => {
  const old = snap; snap = null
  const b = body.value
  if (!old || !b || !b.isConnected) return
  const rows = [...b.querySelectorAll<HTMLTableRowElement>('tr.data-row[data-k]')]
  if (!rows.length) return
  const keep = new Set<string>(), bg = solidBg(b)
  let n = 0, gone = 0
  old.forEach((_, k) => { if (!rows.some(tr => tr.dataset.k === k)) gone++ })
  for (const tr of rows) {
    const k = tr.dataset.k as string, o = old.get(k)
    if (!o) { tr.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: Math.min(n++, 8) * 25, easing: 'ease-out', fill: 'backwards' }); continue }
    keep.add(k)
    const dy = o.top - tr.getBoundingClientRect().top
    if (Math.abs(dy) > 0.5 && Math.abs(dy) < innerHeight * 0.8) {
      if (gone && bg) { tr.style.background = bg; setTimeout(() => { tr.style.background = '' }, 420) }
      tr.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 400, easing: EZ })
    }
    ;[...tr.cells].forEach((c, i) => { if (o.cells[i] != null && (c.textContent || '') !== o.cells[i]) c.firstElementChild ? (c.firstElementChild as HTMLElement).animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 250, delay: 70, easing: 'ease-out', fill: 'backwards' }) : c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, delay: 70, fill: 'backwards' }) })
  }
  if (!gone) return
  const host = b.closest('.table-wrap') as HTMLElement | null, tbl = b.closest('table') as HTMLTableElement | null
  if (!host || !tbl) return
  const hr = host.getBoundingClientRect()
  host.style.isolation = 'isolate'
  old.forEach((o, k) => {
    if (keep.has(k)) return
    const g = document.createElement('table')
    g.className = tbl.className; g.setAttribute('aria-hidden', 'true'); g.inert = true
    Object.assign(g.style, { position: 'absolute', left: `${o.left - hr.left}px`, top: `${o.top - hr.top}px`, width: `${o.width}px`, tableLayout: 'fixed', pointerEvents: 'none', zIndex: '-1', margin: '0', minWidth: '0' })
    const cg = document.createElement('colgroup'); o.widths.forEach(w => { const c = document.createElement('col'); c.style.width = `${w}px`; cg.appendChild(c) })
    const tb = document.createElement('tbody'); tb.appendChild(o.el)
    g.append(cg, tb); host.appendChild(g)
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, easing: 'ease-out', fill: 'forwards' }).onfinish = () => g.remove()
  })
})
</script>

<template>
  <!-- 12/02 重新读数据时不再整个变暗（以前 55%），数据留着、右上角蓝点闪 -->
  <HScroll :class="['table-wrap', loading && data.length && 'is-refreshing']" label="表格可以左右滑">
    <table class="table" :style="minWidth ? { minWidth: `${minWidth}px` } : undefined" :aria-busy="loading">
      <thead>
        <tr>
          <th v-if="selectable" class="col-check">
            <Checkbox :model-value="allChecked" :indeterminate="someChecked" label="" @update:model-value="toggleAll" />
          </th>
          <th v-for="col in columns" :key="col.key" :class="col.className" :style="cellStyle(col)" scope="col">
            <span class="th-inner">{{ col.title }}</span>
          </th>
        </tr>
      </thead>
      <tbody ref="body">
        <template v-if="loading && !data.length">
          <tr v-for="i in 6" :key="`sk${i}`">
            <td v-if="selectable" class="col-check"><span class="skeleton" style="width: 17px; height: 17px; border-radius: 5px" /></td>
            <td v-for="(col, ci) in columns" :key="col.key">
              <span class="skeleton" :style="{ width: `${36 + ((i * 7 + ci * 13) % 48)}%` }" />
            </td>
          </tr>
        </template>
        <tr v-else-if="!flatRows.length">
          <td :colspan="colspan" style="height: auto"><EmptyState :title="emptyText" /></td>
        </tr>
        <template v-else>
          <tr
            v-for="item in flatRows"
            :key="item.row[rowKey]"
            :class="['data-row', selected.includes(item.row[rowKey]) && 'is-selected']"
            :data-k="String(item.row[rowKey])"
            @click="emit('row-click', item.row)"
          >
            <td v-if="selectable" class="col-check">
              <Checkbox :model-value="selected.includes(item.row[rowKey])" @update:model-value="toggleRow(item.row[rowKey])" />
            </td>
            <td v-for="(col, ci) in columns" :key="col.key" :class="col.className" :style="{ textAlign: col.align }">
              <span v-if="tree && ci === 0" class="tree-cell" :style="{ paddingLeft: `${item.depth * 20}px` }">
                <button
                  type="button"
                  :class="['tree-toggle', !item.hasChildren && 'is-leaf', expanded.has(item.row[rowKey]) && 'is-open']"
                  :aria-label="expanded.has(item.row[rowKey]) ? '收起' : '展开'"
                  :aria-expanded="item.hasChildren ? expanded.has(item.row[rowKey]) : undefined"
                  :tabindex="item.hasChildren ? 0 : -1"
                  @click.stop="toggleExpand(item.row[rowKey])"
                ><Icon name="chevronRight" :size="14" /></button>
                <slot :name="`cell-${col.key}`" :row="item.row" :depth="item.depth">{{ item.row[col.key] }}</slot>
              </span>
              <slot v-else-if="$slots[`cell-${col.key}`]" :name="`cell-${col.key}`" :row="item.row" :depth="item.depth" />
              <span v-else class="cell-text" :title="String(item.row[col.key] ?? '')">{{ item.row[col.key] ?? '—' }}</span>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </HScroll>
</template>
