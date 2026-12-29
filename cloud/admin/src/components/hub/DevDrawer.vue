<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Drawer from '@/components/ui/Drawer.vue'
import Tag from '@/components/ui/Tag.vue'
import { get } from '@/api'
import { ago, day, dt, full, pxText, onText } from '@/utils/fmt'
import { hotIn, hotNew, hotOne, hotVer } from '@/utils/hotver'

/* 一台路由器的「详细信息」（用户 11/30 12:01「在路由器加一个详细信息，要全部信息」）：
   官网存的这台的全部记录、心跳报的每一项、状态和事件、发给手机的通知、云端备份、账号、补丁、推版本、升级提醒、续期、操作记录。
   钥匙、备份内容、手机推送地址官网不给；兼容上报是匿名的，跟专属网址编号对不上 */
const props = defineProps<{ sub: string; name?: string }>()
const emit = defineEmits<{ (e: 'close'): void }>()
const info = ref<any>(null)
const err = ref('')
// 上线记录是空的：5.x 和 6.0.1 以前的面板不报打开面板的时间（用户 11/30 13:07 看 5.2.3 那台写「没打开过」，不对）
const poEmpty = computed(() => {
  const w = info.value?.w, v = String(w?.rep?.ver || info.value?.d?.ver || '').replace(/^v/, '')
  if (w?.po) return '最后一次 ' + full(w.po) + '（之前的没记，从 11/30 起记）'
  if (!v) return '还没收到心跳'
  if (/^[0-5]\./.test(v)) return 'v' + v + ' 的面板不报，6.0.1 起才有'
  return '没打开过'
})
async function load() {
  info.value = null; err.value = ''
  try { info.value = await get(`devices/${props.sub}/detail`) } catch (x: any) { err.value = x?.message || '读不出来' }
}
watch(() => props.sub, (v) => { if (v) load() }, { immediate: true })

const OK: Record<string, string> = { ok: '正常', down: '不通', '': '没报' }
const ok = (v: any) => (v == null ? '没报' : OK[String(v)] ?? String(v))
const ED: Record<string, string> = { ai: 'AI 版', local: '本地版', noai: '纯面板版（旧）' }
const VP: Record<string, string> = { wait: '等主人确认', ok: '主人点了装', done: '已装好', no: '主人不装', exp: '7 天没确认', cancel: '已撤回', fail: '装失败' }
const HRES: Record<string, string> = { ok: '装好', fail: '装失败', back: '退回' }
const LV: Record<string, any> = { ok: 'ok', info: 'info', warn: 'warn', err: 'danger', bad: 'danger' }
const mb = (n: any) => (n == null ? '—' : n + ' MB')
const size = (b: number) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB')
function dur(s: any) {
  s = +s
  if (!(s >= 0)) return '—'
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return d ? d + ' 天 ' + h + ' 小时' : h ? h + ' 小时 ' + m + ' 分钟' : m + ' 分钟'
}
// 每一行：[名称, 值]；值是空的不显示
type Row = [string, any]
const rows = (r: Row[]) => r.filter(([, v]) => v !== '' && v != null && v !== false)
const ownerTxt = computed(() => {
  const L: any[] = info.value?.users || [], o = L.find((u) => u.owner)
  if (o) return o.email + (o.off ? '（已停用）' : '') + (L.length > 1 ? ` · 还有 ${L.length - 1} 个账号` : '')
  return L.length ? '没有主账号 · 绑了 ' + L.length + ' 个账号' : '没绑账号'
})
const basic = computed<Row[]>(() => {
  const d = info.value?.d || {}
  return rows([
    // 主人账号放最前面（用户 11/30 16:55：从看门狗统计点进来「必须看到路由器主人的账号」）
    ['主人账号', ownerTxt.value], ['名称', d.name || '（没起名）'], ['专属网址编号', d.sub], ['型号', d.model || '未知'], ['开通', full(d.created)], ['邀请码', d.invite],
    ['版本', ED[d.ed] || (d.local ? '本地版' : '')], ['开通状态', d.state === 'ok' ? '已开通' : d.state === 'pending' ? '还没开通完' : d.state],
    ['刚开通还没连上过官网', d.fresh ? '是' : ''], ['最后连上官网（6 小时记一次）', d.seen ? full(d.seen) : ''],
    ['受保护', d.protect ? '是（不能删）' : ''], ['封禁', d.off ? (d.offWhy === 'exp' ? '到期停用' : d.offWhy === 'deleted' ? '在回收站' : '是') : ''],
    ['放进回收站', d.delAt ? full(d.delAt) + (d.delWhy === 'idle' ? '（90 天没上线）' : '') : ''], ['彻底删除', d.purgeAt ? day(d.purgeAt) : ''],
    ['备注', d.anote], ['Cloudflare 隧道', d.tunnel], ['Cloudflare DNS 记录', d.dns],
    ['卸载后用同一个码重装', d.keep ? '是' + (d.keep.exp ? '（到期 ' + day(d.keep.exp) + '）' : '') : ''],
  ])
})
const svc = computed<Row[]>(() => {
  const d = info.value?.d || {}
  return rows([
    ['到期', d.exp ? day(d.exp) + (d.exp < Date.now() ? '（已过期）' : '（还有 ' + Math.ceil((d.exp - Date.now()) / 864e5) + ' 天）') : '不限期'],
    ['加过天数', d.grants ? d.grants + ' 次' : ''],
    ['用过的续期码', (info.value?.ren || []).filter((k: any) => k.used).map((k: any) => k.code + '（' + k.days + ' 天，' + day(k.used) + '）').join('、')],
  ])
})
const beat = computed<Row[]>(() => {
  const w = info.value?.w
  if (!w) return []
  const r = w.rep || {}, s = w.s || {}
  return rows([
    ['现在', onText(s.state, w.last) + (s.msg ? '：' + s.msg : '') + (s.since ? '（' + ago(s.since) + '起）' : '')],
    ['最后一次心跳', w.last ? full(w.last) + '（' + ago(w.last) + '）' : '还没收到'],
    ['面板版本', r.ver ? 'v' + hotVer(r.ver, r.hot) : ''], ['托管版本', ED[r.ed] || ''],
    ['宽带', ok(r.wan)], ['外网', ok(r.net)], ['DNS', ok(r.dns) + (r.dns && r.dns !== 'ok' && r.dnsw ? '：' + r.dnsw : '')], ['隧道', ok(r.tun)], ['面板', ok(r.panel)], ['代理插件进程', ok(r.clash)],
    ['隧道上次断开的原因', r.tcause], ['开机多久', r.up != null ? dur(r.up) : ''], ['可用内存', r.mem != null ? mb(r.mem) : ''], ['内核占用内存', r.slab != null ? mb(r.slab) : ''],
    ['准备好了', r.ready != null ? (r.ready ? '是' : '还没') : ''], ['局域网面板地址', r.lan], ['代理插件', pxText(w.rep && 'px' in w.rep ? (String(r.px || '').split(',').filter(Boolean).map((x: string) => { const [id, en, run] = x.split(':'); return { id, en: en === '1', run: run === '1' } })) : null)],
    ['最后打开面板', w.po ? full(w.po) + '（' + ago(w.po) + '）' : /^v?[0-5]\./.test(String(r.ver || '')) ? '5.x 不报' : '没打开过'],
    ['官网探测专属网址', w.probe ? (w.probe.code === 200 ? '能打开' : '打不开（' + w.probe.code + '，连续 ' + (w.probe.fail || 0) + ' 次）') + ' · ' + ago(w.probe.at) : ''],
    ['收推送的手机', w.phones + ' 台'],
  ])
})
</script>

<template>
  <Drawer :open="!!sub" title="详细信息" :sub="(name || sub) + ' · ' + sub" :width="600" @close="emit('close')">
    <div v-if="err" class="dd-empty bad">{{ err }}</div>
    <div v-else-if="!info" class="dd-empty">读取中…</div>
    <div v-else class="dd">
      <section class="dd-sec"><h4>基本</h4><dl class="dd-kv"><template v-for="[k, v] in basic" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl></section>
      <section class="dd-sec"><h4>托管服务</h4><dl class="dd-kv"><template v-for="[k, v] in svc" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
        <div v-if="info.ap.length" class="dd-list"><div v-for="(a, i) in info.ap" :key="i" class="dd-li"><b>续期申请 {{ { pending: '等审核', ok: '通过', no: '没通过' }[a.status as string] || a.status }}</b>{{ a.days ? ' · ' + a.days + ' 天' : '' }} · {{ dt(a.at) }}{{ a.email ? ' · ' + a.email : '' }}<span v-if="a.note" class="dd-sub">留言：{{ a.note }}</span><span v-if="a.reason" class="dd-sub">没通过的原因：{{ a.reason }}</span></div></div>
      </section>
      <section class="dd-sec"><h4>心跳和状态</h4>
        <p v-if="!info.w" class="dd-empty sm">{{ info.d.state === 'ok' ? '读不到心跳' : '还没开通完，没有心跳' }}</p>
        <dl v-else class="dd-kv"><template v-for="[k, v] in beat" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></template></dl>
      </section>
      <section v-if="info.w" class="dd-sec"><h4>上线记录（打开面板）</h4>
        <p v-if="!info.w.poh.length" class="dd-empty sm">{{ poEmpty }}</p>
        <div v-else class="dd-list"><div v-for="(x, i) in info.w.poh" :key="i" class="dd-li">{{ dt(x.a) }}{{ x.b - x.a >= 60e3 ? ' – ' + dt(x.b).replace(/^.* /, '') : '' }} · {{ x.b - x.a >= 60e3 ? '用了 ' + dur((x.b - x.a) / 1000) : '打开过' }}{{ x.c ? ' · ' + (x.c[0] === 'a' ? '安卓 App ' + x.c.slice(1) : x.c[0] === 'p' ? '电脑版 ' + x.c.slice(1) : '浏览器') : '' }}<span v-if="i === 0" class="dd-sub">{{ ago(x.b) }}</span></div></div>
      </section>
      <section class="dd-sec"><h4>账号（{{ info.users.length }}）</h4>
        <p v-if="!info.users.length" class="dd-empty sm">没有账号绑定这台</p>
        <div v-else class="dd-list"><div v-for="(u, i) in info.users" :key="i" class="dd-li"><b>{{ u.email }}</b> · {{ u.owner ? '主账号' : u.sub ? '子账号' : '绑定的账号' }}{{ u.off ? ' · 已停用' : '' }}<span v-if="u.perms" class="dd-sub">权限：{{ u.perms.join('、') || '只看' }}</span></div></div>
        <p v-if="info.d.joins" class="dd-sub">没用掉的加入码 {{ info.d.joins }} 个（「账号和权限」里看）</p>
      </section>
      <section class="dd-sec"><h4>版本和补丁</h4>
        <dl class="dd-kv">
          <template v-if="info.pin"><dt>固定在</dt><dd>{{ hotOne(info.pin.base, info.pin.n) }}{{ hotNew(info.pin.base) ? '' : '（v' + info.pin.base + '）' }}</dd></template>
          <template v-if="info.vp"><dt>开发者推的版本</dt><dd>v{{ info.vp.ver }}{{ info.vp.ch === 'beta' ? ' 尝鲜版' : '' }} · {{ VP[info.vp.st] || info.vp.st }} · {{ dt(info.vp.at) }}{{ info.vp.note ? ' · ' + info.vp.note : '' }}{{ info.vp.why ? ' · 没装成：' + info.vp.why : '' }}</dd></template>
          <template v-if="info.ov"><dt>升级提醒</dt><dd>提醒升到 v{{ info.ov.to }} {{ info.ov.n || 0 }} 次（最近 {{ ago(info.ov.at) }}{{ info.ov.by === 'admin' ? '，后台手动' : '' }}{{ info.ov.push ? '，推送' : '' }}{{ info.ov.mail ? '，邮件' : '' }}）{{ info.ovOff ? ' · 已关掉' : '' }}</dd></template>
          <template v-else-if="info.ovOff"><dt>升级提醒</dt><dd>已关掉</dd></template>
        </dl>
        <p v-if="!info.hot.length" class="dd-empty sm">没有补丁记录</p>
        <div v-else class="dd-list"><div v-for="h in info.hot" :key="h.v" class="dd-li"><b>{{ h.n && h.n <= hotIn(h.base) ? hotOne(h.base, h.n) : 'v' + (h.n ? hotVer(h.base, h.n) : h.base + ' V0') }}</b> · <span :class="h.res === 'fail' && 'bad'">{{ HRES[h.res] || h.res }}</span><span v-for="(f, i) in h.fails" :key="i" class="dd-sub">{{ f.back ? '退回' : f.soft ? '下载失败' : '装失败' }}：{{ f.err }}{{ f.c > 1 ? '（' + f.c + ' 次）' : '' }} · {{ dt(f.at) }}</span></div></div>
      </section>
      <section v-if="info.w" class="dd-sec"><h4>云端备份（{{ info.w.bk.length }}）</h4>
        <p v-if="!info.w.bk.length" class="dd-empty sm">没有</p>
        <div v-else class="dd-list"><div v-for="(b, i) in info.w.bk" :key="i" class="dd-li">{{ dt(b.at) }} · {{ size(b.size) }}{{ b.files ? ' · ' + b.files + ' 个文件' : '' }}{{ b.enc ? ' · 加密' : '' }}{{ b.name ? ' · ' + b.name : '' }}</div></div>
      </section>
      <section v-if="info.w" class="dd-sec"><h4>状态记录（最近 {{ info.w.events.length }} 条）</h4>
        <p v-if="!info.w.events.length" class="dd-empty sm">没有</p>
        <div v-else class="dd-list"><div v-for="(e, i) in info.w.events" :key="i" class="dd-li"><Tag :tone="LV[e.lvl] || 'neutral'">{{ dt(e.t) }}</Tag> {{ e.msg }}<span v-if="e.detail" class="dd-sub">{{ e.detail }}</span></div></div>
      </section>
      <!-- 看门狗统计（用户 11/30 16:36「还能点进去查看是哪个路由器报错」）：路由器自己报的问题，11/30 起官网才存（只存标题和 DNS 原因，不存日志） -->
      <section v-if="info.w" class="dd-sec"><h4>路由器报的问题（最近 {{ (info.w.wdl || []).length }} 条）</h4>
        <p v-if="!(info.w.wdl || []).length" class="dd-empty sm">没有（11/30 起才记）</p>
        <div v-else class="dd-list"><div v-for="(x, i) in info.w.wdl" :key="i" class="dd-li"><Tag :tone="LV[x.lvl] || 'neutral'">{{ dt(x.t) }}</Tag> {{ x.title }}<span v-if="x.why" class="dd-sub">{{ x.why }}</span></div></div>
      </section>
      <section v-if="info.w" class="dd-sec"><h4>重启（最近 {{ (info.w.rb || []).length }} 次）</h4>
        <p v-if="!(info.w.rb || []).length" class="dd-empty sm">没有（11/30 起才记）</p>
        <div v-else class="dd-list"><div v-for="(x, i) in info.w.rb" :key="i" class="dd-li">{{ dt(x.t) }}{{ x.up ? ' · 之前开机 ' + dur(x.up) : '' }}</div></div>
      </section>
      <section v-if="info.w" class="dd-sec"><h4>官网发给手机的通知（最近 {{ info.w.notes.length }} 条）</h4>
        <p v-if="!info.w.notes.length" class="dd-empty sm">没有</p>
        <div v-else class="dd-list"><div v-for="(n, i) in info.w.notes" :key="i" class="dd-li"><b>{{ n.title }}</b> · {{ dt(n.t) }}<span v-if="n.body" class="dd-sub">{{ n.body }}</span></div></div>
      </section>
      <section class="dd-sec"><h4>这台的记录</h4>
        <p v-if="!info.rl.length" class="dd-empty sm">没有</p>
        <div v-else class="dd-list"><div v-for="(x, i) in info.rl" :key="i" class="dd-li">{{ x.ic }} {{ x.x }} · {{ dt(x.t) }}</div></div>
      </section>
      <section class="dd-sec"><h4>后台操作记录</h4>
        <p v-if="!info.alog.length" class="dd-empty sm">没有</p>
        <div v-else class="dd-list"><div v-for="(x, i) in info.alog" :key="i" class="dd-li"><b>{{ x.op }}</b>{{ x.detail ? ' · ' + x.detail : '' }} · {{ dt(x.t) }}{{ x.by && x.by !== 'admin' ? ' · ' + x.by : '' }}</div></div>
      </section>
      <p class="dd-sub">路由器钥匙、隧道钥匙、备份内容、手机推送地址官网不显示。兼容上报是匿名的，跟这台对不上。</p>
    </div>
  </Drawer>
</template>

<style scoped>
.dd { display: grid; gap: 20px; text-wrap: pretty; }
.dd-sec h4 { margin: 0 0 10px; font-size: 14px; }
.dd-kv { display: grid; grid-template-columns: minmax(96px, max-content) minmax(0, 1fr); gap: 6px 14px; margin: 0; font-size: 13px; line-height: 1.55; }
.dd-kv dt { color: var(--text-2, var(--muted)); }
.dd-kv dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.dd-list { display: grid; gap: 8px; margin-top: 10px; }
.dd-li { font-size: 13px; line-height: 1.6; min-width: 0; overflow-wrap: anywhere; padding-bottom: 8px; border-bottom: 1px solid var(--line, rgba(127, 127, 127, .16)); }
.dd-li:last-child { border-bottom: 0; padding-bottom: 0; }
.dd-sub { display: block; font-size: 12.5px; color: var(--text-2, var(--muted)); overflow-wrap: anywhere; }
.dd-empty { padding: 24px 0; text-align: center; color: var(--text-2, var(--muted)); }
.dd-empty.sm { padding: 4px 0; text-align: left; font-size: 13px; }
.bad { color: var(--red-text); }
@media (max-width: 480px) { .dd-kv { grid-template-columns: minmax(84px, 38%) minmax(0, 1fr); } }
</style>
