<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Panel from '@/components/ui/Panel.vue'
import Button from '@/components/ui/Button.vue'
import Tag from '@/components/ui/Tag.vue'
import TextInput from '@/components/ui/TextInput.vue'
import FilterBar from '@/components/ui/FilterBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Pagination from '@/components/ui/Pagination.vue'
import { get, post } from '@/api'
import { usePaged } from '@/composables/paged'
import { confirm } from '@/composables/confirm'
import { pushToast, toastError } from '@/composables/toast'
import { ago } from '@/utils/fmt'
import Modal from '@/components/ui/Modal.vue'
import { copyText } from '@/utils/clipboard'

/* 6.7 第 28 项「帮助改进かぐや」：同意了的用户发来的，她没听懂、做错了被撤回或纠正的那几句。
   一样的合成一条；标「能用」「不要」，导出的文件给以后训练出题用。没有账号、没有是哪台路由器 */
interface Row { key: string; k: 'lost' | 'undo' | 'fix'; q: string; a: string; w: string; c: string; wc: string; n: number; r: number; at: number; last: number; v: string; st: '' | 'ok' | 'no' }
const KN: Record<string, string> = { lost: '没听懂', undo: '撤回了', fix: '纠正了' }
const list = ref<Row[]>([])
const loading = ref(true)
const q = ref('')
const f = ref('new')
const cnt = computed(() => ({ new: list.value.filter(x => !x.st).length, ok: list.value.filter(x => x.st === 'ok').length, no: list.value.filter(x => x.st === 'no').length, all: list.value.length }))
const rows = computed(() => { const s = q.value.trim().toLowerCase(); return list.value.filter(x => (f.value === 'all' || (f.value === 'new' ? !x.st : x.st === f.value)) && (!s || [x.q, x.a, x.w].join(' ').toLowerCase().includes(s))) })
const { page, pageSize, total, view } = usePaged(rows, 30)
const mcp = ref<{ at: number; last: number } | null>(null)
const url = ref('')
async function load() { try { const r = await get('kimp'); list.value = r.list; mcp.value = r.mcp } catch (e) { toastError(e, '读不出来') } finally { loading.value = false } }
async function mark(x: Row, st: '' | 'ok' | 'no') { const old = x.st; x.st = st; try { await post('kimp/mark', { keys: [x.key], st }) } catch (e) { x.st = old; toastError(e, '没标上') } }
async function del(x: Row) {
  if (!(await confirm({ title: '删掉这条', message: x.q, confirmText: '删掉', danger: true }))) return
  try { await post('kimp/mark', { keys: [x.key], st: 'del' }); list.value = list.value.filter(y => y.key !== x.key); pushToast('删掉了') } catch (e) { toastError(e, '没删掉') }
}
// 导出现在筛出来的这些；一行一条
function save() {
  const t = rows.value.map(x => JSON.stringify({ kind: x.k, said: x.q, heard: x.a, heard_code: x.c, want: x.w, want_code: x.wc, times: x.n, people: x.r, mark: x.st, ver: x.v })).join('\n') + '\n'
  const a = document.createElement('a'), d = new Date()
  a.href = URL.createObjectURL(new Blob([t], { type: 'application/x-ndjson' })); a.download = `kaguya-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.jsonl`
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); pushToast(`导出了 ${rows.value.length} 条`)
}
// Claude 连接器：在 Claude 里加这个地址，它能读这一页的反馈、上传模型；放开、退回、停用只在这里点。字是用户 12/27 看过表定的
async function key(act: 'new' | 'off') {
  if (act === 'off' ? !(await confirm({ title: '关闭连接器', message: '原地址立即失效', confirmText: '关闭', danger: true })) : mcp.value && !(await confirm({ title: '更换地址', message: '原地址立即失效\n需在 Claude 中重新添加', confirmText: '更换地址' }))) return
  try { const r = await post('kimp/key', { act }); url.value = act === 'new' ? `${location.origin}/kimp/${r.key}/mcp` : ''; mcp.value = act === 'new' ? { at: Date.now(), last: 0 } : null; if (act === 'off') pushToast('已关闭') } catch (e) { toastError(e, '操作失败') }
}
// 模型：上传、放开到几成、退回、停用。字是用户 12/26 看过表定的
interface Kym { cur: string; prev: string; pct: number; off: boolean; at: number; files: Record<string, { n: string; z: number; at: number; by?: string }>; known: { n: string; s: string; z: number }[] }
const kym = ref<Kym | null>(null)
const kyBusy = ref('')
const pick = ref<HTMLInputElement | null>(null)
const kyName = (s: string) => (kym.value?.files[s] ? kym.value.files[s].n + ' ' + (kym.value.files[s].z / 1e6).toFixed(1) + ' MB' : '')
const kySt = computed(() => { const m = kym.value; return !m || !m.cur ? '' : m.off ? '已停用' : m.pct === 100 ? '已全部放开' : m.pct ? `已放开 ${m.pct}%` : '已上传' })
async function kyUp(e: Event) {
  const i = e.target as HTMLInputElement, f = i.files && i.files[0]; i.value = ''; if (!f) return; kyBusy.value = 'up'
  try { kym.value = await post('kym/up', f); pushToast('已上传') } catch (x) { toastError(x, '上传失败') } finally { kyBusy.value = '' }
}
async function kyAct(act: string) {
  if (act === 'back' && !(await confirm({ title: '退回上一版', message: '所有路由器在 1 小时内恢复使用上一版', confirmText: '退回上一版', danger: true }))) return
  if (act === 'off' && !(await confirm({ title: '停用模型', message: '所有路由器恢复使用自带的旧模型', confirmText: '停用', danger: true }))) return
  kyBusy.value = act; try { kym.value = await post('kym/act', { act }); pushToast(act === 'back' ? '已退回' : act === 'off' ? '已停用' : act === '100' ? '已全部放开' : `已放开到 ${act}%`) } catch (x) { toastError(x, '操作失败') } finally { kyBusy.value = '' }
}
onMounted(async () => { try { kym.value = await get('kym') } catch (e) { toastError(e, '读取失败') } })
async function copy() { (await copyText(url.value)) ? pushToast('已复制') : pushToast('复制失败 请长按地址复制', 'info') }
onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="かぐや" desc="用户同意发来的，她没听懂和做错的那几句。一样的合成一条，90 天没人再发的自动删。"><Button icon="download" :disabled="!rows.length" @click="save">导出这 {{ rows.length }} 条</Button></PageHeader>
    <Panel class="reveal">
      <FilterBar v-model="f" :items="[{ k: 'new', n: '没看', c: cnt.new }, { k: 'ok', n: '能用', c: cnt.ok }, { k: 'no', n: '不要', c: cnt.no }, { k: 'all', n: '全部', c: cnt.all }]" label="筛选" style="margin-bottom: 12px">
        <TextInput v-model="q" icon="search" placeholder="搜他说的、她以为的" clearable />
      </FilterBar>
      <div class="hub-list">
        <div v-for="x in view" :key="x.key" class="hub-row">
          <div class="hub-row-main">
            <div class="hub-row-title"><span style="overflow-wrap: anywhere">{{ x.q }}</span><Tag :tone="x.k === 'lost' ? 'info' : 'danger'">{{ KN[x.k] }}</Tag><Tag v-if="x.st" :tone="x.st === 'ok' ? 'ok' : 'neutral'" dot>{{ x.st === 'ok' ? '能用' : '不要' }}</Tag></div>
            <div class="hub-row-meta"><template v-if="x.a">{{ x.k === 'lost' ? '她猜' : '她以为' }}：{{ x.a }}</template><template v-if="x.a && x.w"> · </template><template v-if="x.w">他要的：{{ x.w }}</template><template v-if="!x.a && !x.w">不知道他要什么</template></div>
            <div class="hub-row-meta">{{ x.n }} 次 · {{ x.r }} 个人 · {{ ago(x.last) }}<template v-if="x.v"> · v{{ x.v }}</template></div>
          </div>
          <div class="hub-row-acts">
            <Button size="sm" :variant="x.st === 'ok' ? 'primary' : 'ghost'" @click="mark(x, x.st === 'ok' ? '' : 'ok')">能用</Button>
            <Button size="sm" :variant="x.st === 'no' ? 'primary' : 'ghost'" @click="mark(x, x.st === 'no' ? '' : 'no')">不要</Button>
            <Button size="sm" variant="ghost" @click="del(x)">删掉</Button>
          </div>
        </div>
        <EmptyState v-if="!loading && !view.length" :title="list.length ? '这一类没有' : '还没有人发来'" icon="chat" />
      </div>
      <Pagination v-if="total > pageSize" v-model:page="page" v-model:page-size="pageSize" :total="total" />
    </Panel>
    <Panel title="模型" class="reveal" style="margin-top: 16px">
      <div v-if="kym && kym.cur" class="hub-row">
        <div class="hub-row-main">
          <div class="hub-row-title">{{ kyName(kym.cur) }} <Tag :tone="kym.off ? 'neutral' : kym.pct ? 'ok' : 'info'" dot>{{ kySt }}</Tag></div>
          <div class="hub-row-meta">{{ kym.off || !kym.pct ? '' : '正在使用 · ' }}{{ kym.files[kym.cur]?.by === 'claude' ? '由 Claude 上传 · ' : '' }}{{ ago(kym.at) }}</div>
        </div>
      </div>
      <div v-if="kym && kym.prev && !kym.off" class="hub-row">
        <div class="hub-row-main"><div class="hub-row-title">{{ kyName(kym.prev) }} <Tag tone="neutral">上一版</Tag></div></div>
      </div>
      <div class="kym-acts">
        <input ref="pick" type="file" accept=".kgn" hidden @change="kyUp">
        <Button size="sm" :variant="kym && kym.cur ? 'ghost' : 'primary'" icon="upload" :loading="kyBusy === 'up'" @click="pick?.click()">上传模型</Button>
        <template v-if="kym && kym.cur">
          <Button v-if="kym.off || kym.pct < 10" size="sm" variant="primary" :loading="kyBusy === '10'" @click="kyAct('10')">放开到 10%</Button>
          <Button v-if="!kym.off && kym.pct === 10" size="sm" variant="primary" :loading="kyBusy === '50'" @click="kyAct('50')">放开到 50%</Button>
          <Button v-if="!kym.off && kym.pct === 50" size="sm" variant="primary" :loading="kyBusy === '100'" @click="kyAct('100')">全部放开</Button>
          <Button v-if="kym.prev && !kym.off" size="sm" variant="ghost" :loading="kyBusy === 'back'" @click="kyAct('back')">退回上一版</Button>
          <Button v-if="!kym.off && kym.pct > 0" size="sm" variant="ghost" :loading="kyBusy === 'off'" @click="kyAct('off')">停用</Button>
        </template>
      </div>
    </Panel>
    <Panel title="Claude 连接器" class="reveal" style="margin-top: 16px">
      <div class="hub-row">
        <div class="hub-row-main">
          <div class="hub-row-title">查看反馈和上传模型 <Tag :tone="mcp ? 'ok' : 'neutral'" dot>{{ mcp ? '已开启' : '已关闭' }}</Tag></div>
          <div v-if="mcp" class="hub-row-meta">{{ ago(mcp.at) }}生成 · {{ mcp.last ? '上次使用 ' + ago(mcp.last) : '未使用' }}</div>
        </div>
        <div class="hub-row-acts"><Button size="sm" :variant="mcp ? 'ghost' : 'primary'" @click="key('new')">{{ mcp ? '更换地址' : '生成地址' }}</Button><Button v-if="mcp" size="sm" variant="ghost" @click="key('off')">关闭</Button></div>
      </div>
    </Panel>
    <Modal :open="!!url" title="连接器地址" @close="url = ''">
      <p class="page-desc" style="margin: 0 0 10px">地址仅显示一次<br>在 Claude 设置中添加自定义连接器</p>
      <code style="display: block; padding: 12px; border-radius: 12px; background: var(--fill, rgba(127,127,127,.12)); overflow-wrap: anywhere; user-select: all">{{ url }}</code>
      <template #footer><Button variant="ghost" @click="url = ''">关闭</Button><Button variant="primary" @click="copy">复制</Button></template>
    </Modal>
  </div>
</template>

<style scoped>
.kym-acts { display: flex; flex-wrap: wrap; gap: 8px; padding: 12px 0 2px }
</style>
