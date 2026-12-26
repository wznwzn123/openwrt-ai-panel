<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Panel from '@/components/ui/Panel.vue'
import Button from '@/components/ui/Button.vue'
import Tag from '@/components/ui/Tag.vue'
import Segmented from '@/components/ui/Segmented.vue'
import FilterBar from '@/components/ui/FilterBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import DevDrawer from '@/components/hub/DevDrawer.vue'
import { get, post } from '@/api'
import { confirm } from '@/composables/confirm'
import { pushToast, toastError } from '@/composables/toast'
import { ago, day } from '@/utils/fmt'
import { hotVer } from '@/utils/hotver'

/* 看门狗统计（用户 11/30 16:33「后台再加一个统计看门狗报告的各种类型问题，要详细」；16:36「还能点进去查看是哪个路由器报错」）
   按类型：次数、几台、还没好的、持续多久、最近一次；点开看原因、版本、型号、每一台，再点一台打开它的「详细信息」。
   每类里的旧版本路由器能一键提醒升级（用户 16:33「两个都要」）。按路由器：哪台出问题最多 */
const days = ref<1 | 7 | 30>(7)
const view = ref('type')
const data = ref<any>(null)
const loading = ref(true)
const open = ref<Record<string, boolean>>({})
const det = ref<{ sub: string; name: string }>({ sub: '', name: '' })
const G = [{ g: 'cloud', n: '官网按心跳判断' }, { g: 'router', n: '路由器自己报的' }, { g: 'reboot', n: '重启' }]
const types = computed<any[]>(() => data.value?.types || [])
const of = (g: string) => types.value.filter((t) => t.g === g)
const TN = computed(() => Object.fromEntries(types.value.map((t) => [t.k, t.name])))
// 一下子的事（内存、内核、看门狗、重启）不算持续多久
const once = (t: any) => !t.avg && !t.open
function dur(ms: number) {
  const s = ms / 1000
  if (s < 60) return '不到 1 分钟'
  if (s < 3600) return Math.round(s / 60) + ' 分钟'
  if (s < 86400) return (s / 3600).toFixed(1).replace(/\.0$/, '') + ' 小时'
  return (s / 86400).toFixed(1).replace(/\.0$/, '') + ' 天'
}
const vt = (v: string, h?: number) => (v ? 'v' + hotVer(v, h) : '版本未知')
const kinds = (p: any) => Object.entries(p.k as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, n]) => (TN.value[k] || k) + (n > 1 ? ' × ' + n : '')).join('、')
async function load() {
  loading.value = true
  try { data.value = await get(`wdstats?days=${days.value}`) } catch (e) { toastError(e, '统计读不出来') } finally { loading.value = false }
}
watch(days, load)
onMounted(load)
async function remind(t: any) {
  const n = t.old.length
  if (!(await confirm({ title: `提醒 ${n} 台旧版本升级`, message: `「${t.name}」里的旧版本路由器。推送提醒并给主账号发邮件。12 小时内提醒过的跳过。`, confirmText: '提醒' }))) return
  try {
    const r = await post<any>('oldver', { subs: t.old })
    pushToast(`提醒了 ${r.sent} 台` + (r.skip ? `，跳过 ${r.skip} 台（12 小时内提醒过、已经是最新或很久没上线）` : ''))
  } catch (e) { toastError(e, '没提醒成功') }
}
</script>

<template>
  <div class="page">
    <PageHeader title="看门狗统计" desc="官网按心跳判断的问题、路由器自己报的问题和重启。路由器自己报的和重启从 11/30 起才有。">
      <Segmented v-model="days" label="时间范围" :options="[{ label: '24 小时', value: 1 }, { label: '7 天', value: 7 }, { label: '30 天', value: 30 }]" />
    </PageHeader>
    <div class="hub-stack">
      <div class="wd-sum reveal">
        <div class="wd-sum-i"><span class="side-label">出过问题</span><b>{{ loading ? '—' : data?.probN ?? 0 }}<small> / {{ data?.routers ?? 0 }} 台</small></b></div>
        <div class="wd-sum-i"><span class="side-label">问题次数</span><b>{{ loading ? '—' : data?.n ?? 0 }}<small> 次</small></b></div>
        <div class="wd-sum-i"><span class="side-label">现在还没好</span><b :class="data?.open && 'bad'">{{ loading ? '—' : data?.open ?? 0 }}<small> 个</small></b></div>
      </div>
      <Panel class="reveal">
        <FilterBar v-model="view" :items="[{ k: 'type', n: '按类型', c: types.length }, { k: 'router', n: '按路由器', c: data?.per?.length || 0 }]" label="看法" style="margin-bottom: 12px" />
        <p v-if="data?.cutN" class="hub-row-meta wd-cut">{{ data.cutN }} 台记录太多 只留了最近 300 条 最早到 {{ day(data.cutAt) }}</p>
        <template v-if="view === 'type'">
          <template v-for="grp in G" :key="grp.g">
            <div v-if="of(grp.g).length" class="wd-grp">
              <div class="wd-grp-t">{{ grp.n }}</div>
              <div v-for="t in of(grp.g)" :key="t.k" class="wd-type" :data-k="t.k">
                <button type="button" class="wd-head" :aria-expanded="!!open[t.k]" @click="open[t.k] = !open[t.k]">
                  <span class="wd-name">{{ t.name }}</span>
                  <span v-if="t.k === 'down_old'" class="wd-tags"><Tag tone="neutral">{{ t.routers }} 台</Tag></span>
                  <span v-else class="wd-tags"><Tag v-if="t.open" tone="danger">没好 {{ t.open }}</Tag><Tag tone="neutral">{{ t.n }} 次</Tag><Tag tone="neutral">{{ t.routers }} 台</Tag></span>
                  <span v-if="t.k === 'down_old'" class="wd-meta">最近一台 {{ ago(t.last) }}离线</span>
                  <span v-else class="wd-meta">{{ once(t) ? '' : '共 ' + dur(t.dur) + (t.avg ? ' · 平均 ' + dur(t.avg) : '') + ' · ' }}最近 {{ ago(t.last) }}</span>
                  <svg class="wd-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </button>
                <div v-if="open[t.k]" class="wd-body">
                  <div class="wd-sec">
                    <div class="wd-sec-t">原因</div>
                    <div v-for="w in t.why" :key="w.k" class="wd-why"><span>{{ w.ex }}</span><b>{{ w.n }} 次</b><span v-if="w.b" class="wd-sub">{{ w.b }}</span></div>
                  </div>
                  <div class="wd-sec">
                    <div class="wd-sec-t">版本</div>
                    <div class="wd-chips"><span v-for="x in t.ver" :key="x.v" class="wd-chip">{{ x.v }} · {{ x.n }} 台</span></div>
                  </div>
                  <div class="wd-sec">
                    <div class="wd-sec-t">型号</div>
                    <div class="wd-chips"><span v-for="x in t.model" :key="x.m" class="wd-chip">{{ x.m }} · {{ x.n }} 台</span></div>
                  </div>
                  <div class="wd-sec">
                    <div class="wd-sec-t wd-sec-row"><span>路由器</span><Button v-if="t.old.length" size="sm" icon="bell" @click="remind(t)">提醒 {{ t.old.length }} 台旧版本升级</Button></div>
                    <button v-for="s in t.list" :key="s.sub" type="button" class="wd-dev" @click="det = { sub: s.sub, name: s.name }">
                      <span class="wd-dev-t"><b>{{ s.name }}</b><code>{{ s.sub }}</code><Tag v-if="s.open && t.k !== 'down_old'" tone="danger">没好</Tag><Tag v-if="s.old" tone="warn">旧版</Tag></span>
                      <span class="wd-dm wd-own">{{ s.owner || '没绑账号' }}</span>
                      <span v-if="t.k === 'down_old'" class="wd-dm">{{ s.model || '型号未知' }} · {{ vt(s.ver, s.hot) }} · {{ ago(s.last) }}离线</span>
                      <span v-else class="wd-dm">{{ s.model || '型号未知' }} · {{ vt(s.ver, s.hot) }} · {{ s.n }} 次{{ s.dur ? ' · 共 ' + dur(s.dur) : '' }} · 最近 {{ ago(s.last) }}</span>
                      <span v-if="s.d" class="wd-ds">{{ s.d }}{{ s.b ? ' · ' + s.b : '' }}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </template>
          <EmptyState v-if="!loading && !types.length" title="这段时间没有问题" icon="check" />
        </template>
        <template v-else>
          <div class="wd-perl">
            <button v-for="p in data?.per || []" :key="p.sub" type="button" class="wd-dev wd-per" @click="det = { sub: p.sub, name: p.name }">
              <span class="wd-dev-t"><b>{{ p.name }}</b><code>{{ p.sub }}</code><Tag v-if="p.open" tone="danger">没好 {{ p.open }}</Tag><Tag v-if="p.old" tone="warn">旧版</Tag></span>
              <span class="wd-dm wd-own">{{ p.owner || '没绑账号' }}</span>
              <span class="wd-dm">{{ p.model || '型号未知' }} · {{ vt(p.ver, p.hot) }} · {{ p.n }} 次{{ p.dur ? ' · 共 ' + dur(p.dur) : '' }}</span>
              <span class="wd-ds">{{ kinds(p) }}</span>
            </button>
          </div>
          <EmptyState v-if="!loading && !(data?.per || []).length" title="这段时间没有问题" icon="check" />
        </template>
      </Panel>
    </div>
    <DevDrawer :sub="det.sub" :name="det.name" @close="det = { sub: '', name: '' }" />
  </div>
</template>

<style scoped>
.wd-cut { margin: 0 2px 10px; }
.wd-grp + .wd-grp { margin-top: 18px; }
.wd-grp-t { font-size: 12.5px; font-weight: 600; color: var(--ink-muted); margin: 0 2px 8px; }
.wd-type { border-top: 1px solid var(--line); }
.wd-type:last-child { border-bottom: 1px solid var(--line); }
.wd-head {
  box-sizing: border-box; width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) auto 18px; grid-template-areas: 'name tags chev' 'meta meta chev';
  align-items: center; gap: 4px 10px; padding: 12px 2px; background: none; border: 0; text-align: left; color: inherit; font: inherit; cursor: pointer;
}
.wd-head:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: 8px; }
.wd-name { grid-area: name; font-weight: 600; text-wrap: pretty; }
.wd-tags { grid-area: tags; display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.wd-meta { grid-area: meta; font-size: 12.5px; color: var(--ink-muted); text-wrap: pretty; word-break: keep-all; overflow-wrap: anywhere; }
.wd-chev { grid-area: chev; width: 18px; height: 18px; color: var(--ink-muted); transition: transform .2s; }
.wd-head[aria-expanded='true'] .wd-chev { transform: rotate(180deg); }
.wd-body { display: grid; gap: 14px; padding: 2px 2px 16px; }
.wd-sec-t { font-size: 12px; font-weight: 600; color: var(--ink-muted); margin-bottom: 6px; }
.wd-sec-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.wd-why { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; padding: 6px 0; font-size: 13px; text-wrap: pretty; }
.wd-why b { font-weight: 600; white-space: nowrap; }
.wd-sub { grid-column: 1 / -1; font-size: 12px; color: var(--ink-muted); text-wrap: pretty; overflow-wrap: anywhere; }
.wd-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.wd-chip { font-size: 12.5px; padding: 3px 9px; border-radius: 999px; background: var(--fill); color: var(--ink-soft); }
.wd-dev {
  box-sizing: border-box; width: 100%; display: grid; gap: 3px; padding: 10px 12px; margin-top: 6px; border-radius: 12px; border: 1px solid var(--line);
  background: var(--surface); color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.wd-dev:hover { background: var(--fill); }
.wd-dev:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.wd-dev-t { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.wd-dev-t code { font-size: 12px; color: var(--ink-muted); }
.wd-dm { font-size: 12.5px; color: var(--ink-muted); text-wrap: pretty; }
.wd-own { color: var(--ink-soft); overflow-wrap: anywhere; }
.wd-ds { font-size: 12.5px; color: var(--ink-soft); text-wrap: pretty; overflow-wrap: anywhere; }
.wd-sum { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.wd-sum-i { display: grid; gap: 4px; padding: 14px 16px; border-radius: var(--r-lg); background: var(--surface); border: 1px solid var(--line); min-width: 0; }
.wd-sum-i b { font-size: 26px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
.wd-sum-i b.bad { color: var(--red-text, var(--red)); }
.wd-sum-i small { font-size: 12.5px; font-weight: 500; color: var(--ink-muted); }
@media (max-width: 380px) { .wd-sum { gap: 8px; } .wd-sum-i { padding: 12px; } .wd-sum-i b { font-size: 22px; } }
.wd-perl { display: grid; gap: 8px; min-width: 0; }
.wd-perl .wd-dev { width: auto; margin-top: 0; min-width: 0; }
</style>
