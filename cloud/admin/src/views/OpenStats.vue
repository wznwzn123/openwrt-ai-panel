<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Panel from '@/components/ui/Panel.vue'
import Tag from '@/components/ui/Tag.vue'
import Segmented from '@/components/ui/Segmented.vue'
import FilterBar from '@/components/ui/FilterBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import DevDrawer from '@/components/hub/DevDrawer.vue'
import { get } from '@/api'
import { toastError } from '@/composables/toast'
import { ago } from '@/utils/fmt'

/* 打开方式（6.1 #125，用户 11/30 18:1x「两个都加」、18:16「我要一个单独统计app和网站使用情况，还能打开对应的设备查看使用情况」）：
   大家用安卓 App 还是浏览器打开面板，几台、几次、多久，App 版本分布；按路由器列出来，点一台打开它的「详细信息」。
   6.1 以前的路由器不报用什么打开的，算「没报」 */
const days = ref<1 | 7 | 30>(7)
const data = ref<any>(null)
const loading = ref(true)
const flt = ref('all')
const det = ref<{ sub: string; name: string }>({ sub: '', name: '' })
const KN: Record<string, string> = { app: '安卓 App', pc: '电脑版', web: '浏览器', x: '旧版没报' }
function dur(s: number) {
  if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' 分钟'
  if (s < 86400) return (s / 3600).toFixed(1).replace(/\.0$/, '') + ' 小时'
  return (s / 86400).toFixed(1).replace(/\.0$/, '') + ' 天'
}
const k = (n: string) => data.value?.kinds?.[n] || { routers: 0, n: 0, secs: 0 }
const per = computed<any[]>(() => (data.value?.per || []).filter((p: any) => flt.value === 'all' || p[flt.value] > 0))
const vmax = computed(() => Math.max(1, ...(data.value?.appVers || []).map((x: any) => x.n)))
async function load() {
  loading.value = true
  try { data.value = await get(`openstats?days=${days.value}`) } catch (e) { toastError(e, '统计读不出来') } finally { loading.value = false }
}
watch(days, load)
onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="打开方式" desc="大家用安卓 App、电脑版还是浏览器打开面板。6.1 起的路由器才报，电脑版要 7.1.1 起。">
      <Segmented v-model="days" label="时间范围" :options="[{ label: '24 小时', value: 1 }, { label: '7 天', value: 7 }, { label: '30 天', value: 30 }]" />
    </PageHeader>
    <div class="hub-stack">
      <div class="os-sum reveal">
        <div v-for="n in ['app', 'pc', 'web', 'x']" :key="n" class="os-sum-i" :data-k="n">
          <span class="side-label">{{ KN[n] }}</span>
          <b>{{ loading ? '—' : k(n).routers }}<small> 台</small></b>
          <span class="os-sub">{{ loading ? '' : k(n).n ? k(n).n + ' 次 · ' + dur(k(n).secs) : '没有' }}</span>
        </div>
      </div>
      <Panel class="reveal">
        <div class="os-t">App 版本</div>
        <p v-if="!loading && !(data?.appVers || []).length" class="hub-row-meta">这段时间没人用 App 打开</p>
        <div v-for="x in data?.appVers || []" :key="x.v" class="os-v">
          <span class="os-vn">v{{ x.v }}</span>
          <span class="os-bar"><i :style="{ width: (x.n / vmax) * 100 + '%' }" /></span>
          <b>{{ x.n }} 台</b>
        </div>
      </Panel>
      <Panel class="reveal">
        <FilterBar v-model="flt" :items="[{ k: 'all', n: '全部', c: data?.per?.length || 0 }, { k: 'app', n: 'App', c: k('app').routers }, { k: 'pc', n: '电脑版', c: k('pc').routers }, { k: 'web', n: '浏览器', c: k('web').routers }, { k: 'x', n: '旧版', c: k('x').routers }]" label="筛选" style="margin-bottom: 12px" />
        <div class="os-list">
          <button v-for="p in per" :key="p.sub" type="button" class="os-dev" @click="det = { sub: p.sub, name: p.name }">
            <span class="os-dev-t"><b>{{ p.name }}</b><code>{{ p.sub }}</code><Tag :tone="p.lastK === 'app' ? 'info' : 'neutral'">{{ p.lastK === 'app' && p.appVer ? 'App ' + p.appVer : KN[p.lastK] }}</Tag></span>
            <span class="os-dm os-own">{{ p.owner || '没绑账号' }}</span>
            <span class="os-dm">{{ p.model || '型号未知' }} · {{ p.ver ? 'v' + p.ver : '版本未知' }} · 最近 {{ ago(p.last) }}</span>
            <span class="os-ds">{{ p.n }} 次 · {{ dur(p.secs) }}<template v-if="p.app"> · App {{ p.app }} 次</template><template v-if="p.pc"> · 电脑版 {{ p.pc }} 次</template><template v-if="p.web"> · 浏览器 {{ p.web }} 次</template><template v-if="p.x"> · 旧版没报 {{ p.x }} 次</template></span>
          </button>
        </div>
        <EmptyState v-if="!loading && !per.length" title="这段时间没人打开面板" icon="phone" />
      </Panel>
    </div>
    <DevDrawer :sub="det.sub" :name="det.name" @close="det = { sub: '', name: '' }" />
  </div>
</template>

<style scoped>
.os-sum { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
@media (max-width: 640px) { .os-sum { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.os-sum-i { display: grid; gap: 4px; padding: 14px 16px; border-radius: var(--r-lg); background: var(--surface); border: 1px solid var(--line); min-width: 0; }
.os-sum-i b { font-size: 26px; font-weight: 700; line-height: 1.1; font-variant-numeric: tabular-nums; }
.os-sum-i small { font-size: 12.5px; font-weight: 500; color: var(--ink-muted); }
.os-sub { font-size: 12px; color: var(--ink-muted); text-wrap: pretty; }
@media (max-width: 380px) { .os-sum { gap: 8px; } .os-sum-i { padding: 12px; } .os-sum-i b { font-size: 22px; } }
.os-t { font-size: 12.5px; font-weight: 600; color: var(--ink-muted); margin: 0 2px 10px; }
.os-v { display: grid; grid-template-columns: 72px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 5px 2px; font-size: 13px; }
.os-vn { font-variant-numeric: tabular-nums; white-space: nowrap; }
.os-bar { height: 8px; border-radius: 999px; background: var(--fill); overflow: hidden; }
.os-bar i { display: block; height: 100%; border-radius: inherit; background: var(--accent); }
.os-v b { font-weight: 600; white-space: nowrap; }
.os-list { display: grid; gap: 8px; min-width: 0; }
.os-dev {
  box-sizing: border-box; display: grid; gap: 3px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line);
  background: var(--surface); color: inherit; font: inherit; text-align: left; cursor: pointer; min-width: 0;
}
.os-dev:hover { background: var(--fill); }
.os-dev:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.os-dev-t { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.os-dev-t code { font-size: 12px; color: var(--ink-muted); }
.os-dm { font-size: 12.5px; color: var(--ink-muted); text-wrap: pretty; }
.os-own { color: var(--ink-soft); overflow-wrap: anywhere; }
.os-ds { font-size: 12.5px; color: var(--ink-soft); text-wrap: pretty; overflow-wrap: anywhere; }
</style>
