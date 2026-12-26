<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Panel from '@/components/ui/Panel.vue'
import Button from '@/components/ui/Button.vue'
import Tag from '@/components/ui/Tag.vue'
import TextInput from '@/components/ui/TextInput.vue'
import FilterBar from '@/components/ui/FilterBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import FamDrawer from '@/components/hub/FamDrawer.vue'
import DevDrawer from '@/components/hub/DevDrawer.vue'
import MoreMenu from '@/components/ui/MoreMenu.vue'
import { get, post } from '@/api'
import { ask } from '@/composables/ask'
import { askDays } from '@/composables/days'
import { confirm } from '@/composables/confirm'
import { pushToast, toastError } from '@/composables/toast'
import { ago, day, vNewer, isOn, onText, poText } from '@/utils/fmt'
import { hotNew, hotOne, hotVer, pinChips, pinN } from '@/utils/hotver'

/* 路由器：开通了托管服务的每一台。封禁、加天数、备注、保护、删除先进回收站（30 天内能恢复） */
const devs = ref<any[]>([])
const st = ref<any>({ count: 0, max: 0 })
const trashDays = ref(30)
const latest = ref('')
const beta = ref('') // 挑中的尝鲜版（#96 推版本用）
const loading = ref(true)
const fam = ref<{ sub: string; name: string }>({ sub: '', name: '' })
const det = ref<{ sub: string; name: string }>({ sub: '', name: '' }) // 「详细信息」（用户 11/30 12:01）
// 按钮太多（用户 11/30 12:05「美观一下，记得不要丢东西」）：加天数、详细信息、账号和权限留在外面，其余收进「更多」，一个都不少
const moreOf = (d: any) => [
  { label: '备注', on: () => op(d, 'note') },
  ...(d.state === 'ok' && !d.off ? [{ label: '推版本', on: () => vpPush(d) }] : []),
  ...(d.vp && d.vp.st === 'wait' ? [{ label: '撤回推送', on: () => vpCancel(d) }] : []),
  ...(d.state === 'ok' && (d.hot || d.hotPin) ? [{ label: d.hotPin ? '取消固定补丁' : '退回补丁', on: () => hotPin(d) }] : []),
  // 只提醒这一台（用户 11/30 16:27：行里「更多」只有「关掉升级提醒」，找不到马上提醒一次的按钮）
  ...(FS.old.f(d) && !d.off && !d.ovOff ? [{ label: '提醒升级', on: () => remindOne(d) }] : []),
  ...(d.state === 'ok' ? [{ label: d.ovOff ? '打开升级提醒' : '关掉升级提醒', on: () => ovToggle(d) }] : []),
  { label: d.protect ? '取消保护' : '保护', on: () => op(d, d.protect ? 'unprotect' : 'protect') },
  { label: d.off ? '解封' : '封禁', on: () => op(d, d.off ? 'on' : 'off') },
  ...(!d.prot ? [{ label: '删除', danger: true, on: () => op(d, 'delete') }] : []),
]
const q = ref('')
const f = ref('all')
const live = (d: any) => d.state === 'ok' && d.offWhy !== 'deleted'
const FS: Record<string, { n: string; f: (d: any) => boolean }> = {
  all: { n: '全部', f: d => d.offWhy !== 'deleted' },
  trial: { n: '试用中', f: d => live(d) && d.exp && !d.renewed && !d.off },
  paid: { n: '续过期', f: d => live(d) && d.renewed },
  forever: { n: '不限期', f: d => live(d) && !d.exp },
  soon: { n: '7 天内到期', f: d => live(d) && d.exp && !d.off && d.exp - Date.now() < 7 * 864e5 },
  off: { n: '已停用', f: d => live(d) && d.off },
  // 用户 11/28：按最后打开面板算（6.0 V8 以前的路由器不报，用开通中心 6 小时记一次的时间）
  idle: { n: '7 天没打开面板', f: d => live(d) && !d.off && Date.now() - (d.po || d.seen || d.created) > 7 * 864e5 },
  // 报不上版本的（心跳里没有版本号，v1.3.0 及更早）也算旧版本：它们最需要手动升级
  old: { n: '旧版本', f: d => live(d) && !!latest.value && (d.ver ? vNewer(latest.value, d.ver) : !!d.seen) },
  local: { n: '本地版', f: d => live(d) && d.ed === 'local' },
  edfail: { n: '切换版本失败', f: d => live(d) && !!d.edFail && Date.now() - d.edFail.at < 7 * 864e5 },
  bin: { n: '回收站', f: d => d.offWhy === 'deleted' },
}
// 用户 11/27：筛选改成「常用的分段 + 要处理的下拉」，不再一大片按钮
const fCount = (k: string) => devs.value.filter(FS[k].f).length
const fMain = computed(() => [['all', '全部'], ['trial', '试用'], ['forever', '不限期'], ['paid', '续过期']].map(([k, n]) => ({ k, n, c: fCount(k) })))
const fMore = computed(() => ['soon', 'old', 'idle', 'edfail', 'off', 'local', 'bin'].map(k => ({ k, n: FS[k].n, c: fCount(k), alert: ['soon', 'old', 'idle', 'edfail'].includes(k) })))
// 6.0 第 94 项：托管版的版本、切换版本失败在哪一步
const ED_NAME: Record<string, string> = { ai: 'AI 版', local: '本地版', noai: '纯面板版（旧）' }
const ED_STEP: Record<string, string> = { hub: '官网开通隧道', space: '路由器空间不够', download: '下载隧道程序', tunnel: '连接隧道', write: '写入设置', busy: '正在更新', other: '其他' }
const hit = (d: any) => { const k = q.value.trim().toLowerCase(); return !k || [d.sub, d.name, d.model, d.anote].join(' ').toLowerCase().includes(k) }
const shown = computed(() => devs.value.filter(d => FS[f.value].f(d) && hit(d)).sort((a, b) => f.value === 'bin' ? (a.purgeAt || 0) - (b.purgeAt || 0) : (b.po || b.seen || 0) - (a.po || a.seen || 0)))
const online = computed(() => devs.value.filter(d => live(d) && isOn(d.live)).length)
const vdist = computed(() => {
  const c: Record<string, number> = {}
  for (const d of devs.value.filter(live)) { const k = d.ver || '?'; c[k] = (c[k] || 0) + 1 }
  return Object.keys(c).sort((a, b) => (a === '?' ? 1 : b === '?' ? -1 : vNewer(a, b) ? -1 : 1)).map(k => ({ v: k, n: c[k], old: k !== '?' && !!latest.value && vNewer(latest.value, k) }))
})
const status = (d: any) => d.state !== 'ok' ? '开通中' : d.off ? (d.offWhy === 'exp' ? '已到期暂停' : '已封禁') : '打开面板 ' + poText(d.po, d.ver)
/* 6.0 第 46 项：托管名额上限（后台能调）、满了排队的人 */
const waitList = ref<any[] | null>(null)
async function setMax() {
  const v = await ask({ title: '改名额上限', message: `现在开通了 ${st.value.count} 台。改大以后会马上给排队的人发邮件（空几个发几个）。部署时设的是 ${st.value.maxEnv} 台。`, input: { label: '上限（1–1000 台）', value: String(st.value.max), numeric: true, required: '要填数字' }, confirmText: '保存' })
  if (!v) return
  try { const r = await post('max', { max: +v.value }); st.value = { ...st.value, ...r }; pushToast('名额上限改成 ' + r.max + ' 台') } catch (e) { toastError(e, '改不了') }
}
async function showWait() {
  if (waitList.value) { waitList.value = null; return }
  try { waitList.value = (await get('wait')).list } catch (e) { toastError(e, '排队名单读不出来') }
}
async function load() {
  try {
    const [r, v] = await Promise.all([get('devices'), fetch('/api/router/version', { cache: 'no-store' }).then(x => x.json()).catch(() => ({}))])
    devs.value = r.list; st.value = r; trashDays.value = r.trashDays || 30; latest.value = String(v.version || ''); beta.value = String(r.beta || '')
  } catch (e) { toastError(e, '路由器列表读不出来') } finally { loading.value = false }
}
// 用户 11/27：哪台发升级提醒后台自己定（跟主人点邮件里「不再提醒」是同一个开关）
async function ovToggle(d: any) {
  const name = d.name || d.sub, on = !!d.ovOff
  try { await post(`devices/${d.sub}/${on ? 'ovon' : 'ovoff'}`, {}); pushToast((on ? '已打开' : '已关掉') + '「' + name + '」的升级提醒'); load() } catch (e) { toastError(e, '没改成') }
}
// 按台退回补丁（用户 11/28）：把这台固定在某个补丁，后面的补丁这台都不装，直到取消固定；跟着心跳几分钟内生效
async function hotPin(d: any) {
  const name = d.name || d.sub, key = 's:' + d.sub
  if (d.hotPin) {
    if (!(await confirm({ title: '取消固定补丁：' + name, message: '照常接着装新补丁。', confirmText: '取消固定' }))) return
    try { await post('hotpin', { key, base: d.hotPin.base, n: null }); pushToast('已取消固定'); load() } catch (e) { toastError(e, '没成功') }
    return
  }
  const chips = [] as Array<{ label: string; value: string }>
  chips.push(...pinChips(d.ver, Array.from({ length: Math.min(5, d.hot || 0) }, (_, i) => d.hot - 1 - i)))
  const v = await ask({ title: '退回补丁：' + name, message: `现在 v${hotVer(d.ver, d.hot)}。固定在这个补丁 后面的补丁这台都不装 直到取消固定。`, input: { label: hotNew(d.ver) ? '版本号' : '补丁编号', value: chips[0]?.value ?? '', numeric: !hotNew(d.ver), required: hotNew(d.ver) ? '要填版本号' : '要填编号' }, chips, confirmText: '退回', danger: true })
  if (!v) return
  const n = pinN(d.ver, v.value)
  if (n < 0) { pushToast('没有这个补丁', 'danger'); return }
  try { await post('hotpin', { key, base: d.ver, n }); pushToast('「' + name + '」几分钟内退回 ' + hotOne(d.ver, n)); load() } catch (e) { toastError(e, '没成功') }
}
// #96 给这台推版本（用户 11/30 03:17 弹窗定）：最新正式版（比它新，或它在用尝鲜版 = 退回正式版）或尝鲜版（比它新）；
// 主人在面板里点「装」才装，路由器上照样验签；7 天没确认作废；能附一句说明给主人看
const VP_ST: Record<string, string> = { wait: '等主人确认', ok: '主人点了装', done: '已装好', no: '主人不装', exp: '7 天没确认', cancel: '已撤回', fail: '装失败' }
const VP_TONE: Record<string, any> = { wait: 'info', ok: 'info', done: 'ok', no: 'neutral', exp: 'neutral', cancel: 'neutral', fail: 'danger' }
// 这台面板认不认推送卡片：推版本是 hot-6.0.2-5 里发的（6.0.2 装了 -5 以后、或者比 6.0.2 新）；版本未知当认（跟官网 vpush.js 的 vpCan 一样）
const vpCan = (d: any) => !d.ver || vNewer(d.ver, '6.0.2') || (d.ver === '6.0.2' && +(d.hot || 0) >= 5)
const vpShow = (d: any) => d.vp && (['wait', 'ok'].includes(d.vp.st) || Date.now() - (d.vp.doneAt || d.vp.ackAt || d.vp.at) < 7 * 864e5)
function vpChoices(cur: string, card = true) {
  const o: Array<{ ch: string; ver: string; back: boolean }> = []
  if (latest.value && (!cur || cur !== latest.value)) o.push({ ch: 'stable', ver: latest.value, back: !!cur && vNewer(cur, latest.value) })
  if (card && beta.value && (!cur || vNewer(beta.value, cur)) && beta.value !== latest.value) o.push({ ch: 'beta', ver: beta.value, back: false })
  return o
}
async function vpPush(d: any) {
  const name = d.name || d.sub, card = vpCan(d), cs = vpChoices(d.ver || '', card)
  if (!cs.length) return pushToast('「' + name + '」已经是 v' + d.ver + '，没有更新的版本能推')
  const lab = (c: any) => (c.ch === 'beta' ? '尝鲜版 v' : c.back ? '退回正式版 v' : '正式版 v') + c.ver
  const two = cs.length > 1
  const v = await ask({
    title: '给「' + name + '」推版本',
    message: (d.ver ? '现在 v' + d.ver + (d.hot ? '-h' + d.hot : '') + '。' : '') + (two ? '' : '推' + lab(cs[0]) + '。') + (card ? '主人在面板里点「装」才装，照样验签。7 天没点就作废。' : '这台面板太旧，收不到推送卡片：主人只收到手机推送，打开面板按平常的新版本提示装。') + (d.vp && d.vp.st === 'wait' ? '会换掉现在等确认的 v' + d.vp.ver + '。' : ''),
    input: { label: '给主人看的一句话（选填）', placeholder: '比如：修了你反馈的覆写设置问题', maxlength: 60 },
    ...(two ? { check: { label: '推' + lab(cs[1]) + '（不勾推' + lab(cs[0]) + '）', value: false } } : {}),
    confirmText: '推送',
  })
  if (!v) return
  const c = two && v.check ? cs[1] : cs[0]
  try {
    const r = await post('vpush', { sub: d.sub, ch: c.ch, note: v.value.trim() })
    pushToast('已推送 v' + c.ver + (r.pushed ? '' : ' · 主人没开手机通知'))
    load()
  } catch (e) { toastError(e, '没推送成功') }
}
// 一次推多台（用户 11/30 11:19 弹窗：给筛选出来的那些台推）
const vpMany = computed(() => shown.value.filter((d: any) => d.state === 'ok' && !d.off && d.offWhy !== 'deleted'))
async function vpBatch() {
  // 正式版只算比它旧的（不顺带把在用尝鲜版的退回正式版）
  const ds = vpMany.value, nS = ds.filter((d: any) => vpChoices(d.ver || '', vpCan(d)).some((c) => c.ch === 'stable' && !c.back)).length
  const nB = ds.filter((d: any) => vpChoices(d.ver || '', vpCan(d)).some((c) => c.ch === 'beta')).length
  if (!nS && !nB) return pushToast('这 ' + ds.length + ' 台都没有更新的版本能推')
  const two = !!nS && !!nB
  const v = await ask({
    title: '给筛选出来的 ' + ds.length + ' 台推版本',
    message: (nS ? '正式版 v' + latest.value + '：能推 ' + nS + ' 台。' : '') + (nB ? '尝鲜版 v' + beta.value + '：能推 ' + nB + ' 台。' : '') + '已经是这个版本的、在用尝鲜版的、面板太旧收不到尝鲜版的跳过。主人在面板里点「装」才装，7 天没点就作废。',
    input: { label: '给主人看的一句话（选填）', placeholder: '比如：修了覆写设置读不出来的问题', maxlength: 60 },
    ...(two ? { check: { label: '推尝鲜版 v' + beta.value + '（不勾推正式版 v' + latest.value + '）', value: false } } : {}),
    confirmText: '推送',
  })
  if (!v) return
  const ch = two ? (v.check ? 'beta' : 'stable') : nS ? 'stable' : 'beta'
  try {
    const r = await post('vpush/batch', { subs: ds.map((d: any) => d.sub), ch, note: v.value.trim() })
    pushToast('已推送 ' + r.n + ' 台' + (r.skip && r.skip.length ? ' · 跳过 ' + r.skip.length + ' 台' : ''))
    load()
  } catch (e) { toastError(e, '没推送成功') }
}
async function vpCancel(d: any) {
  const name = d.name || d.sub
  if (!(await confirm({ title: '撤回推送：' + name, message: '主人打开面板不再看到 v' + d.vp.ver + '。', confirmText: '撤回' }))) return
  try { await post('vpush/cancel', { sub: d.sub }); pushToast('已撤回'); load() } catch (e) { toastError(e, '没撤回') }
}
async function op(d: any, o: string) {
  const sub = d.sub, name = d.name || sub
  let body: any
  if (o === 'extend') {
    const n = await askDays({ title: `给「${name}」加天数`, who: sub + (d.anote ? ' · ' + d.anote : ''), cur: d.exp, want: 30, go: '加' }); if (!n) return
    try { const r = await post(`devices/${sub}/extend`, { days: n }); pushToast('已加 ' + n + ' 天，到期 ' + day(r.exp)); load() } catch (e) { toastError(e, '没加上') }
    return
  }
  if (o === 'note') {
    const v = await ask({ title: '备注', message: '给谁的、怎么联系、收了多少钱……只有你能看到。留空就是删掉。', input: { label: '备注', value: d.anote || '', multiline: true, maxlength: 300 }, confirmText: '保存' }); if (!v) return
    try { await post(`devices/${sub}/note`, { note: v.value }); pushToast(v.value ? '备注已保存' : '备注已删除'); load() } catch (e) { toastError(e, '没保存上') }
    return
  }
  if (o === 'delete' || o === 'purge') {
    const v = await ask({ title: (o === 'delete' ? '删除「' : '彻底删除「') + name + '」', message: o === 'delete' ? `先放进回收站：网址马上停用（家里上网不受影响），隧道和云端数据都留着，${trashDays.value} 天内可以一键恢复，之后自动彻底删除。会发邮件通知绑定的 ${(d.users || []).length} 个账号。` : '隧道、网址、云端数据（含备份）全部删掉，不能恢复。用户要用新邀请码重新开通（会收到邮件，写着怎么做）。', match: sub, matchLabel: '输入编号', confirmText: o === 'delete' ? '放进回收站' : '彻底删除', danger: true })
    if (!v) return
    body = { confirm: v.value.toLowerCase() }
  } else {
    const M: Record<string, string> = { off: `封禁后它的网址立刻打不开，推送和备份也停止。确定封禁 ${sub}？`, on: `解封 ${sub}？`, restore: `恢复 ${sub}？网址马上能用，用户什么都不用做。`, protect: `保护 ${sub}？受保护的路由器不能删除。`, unprotect: `取消保护 ${sub}？` }
    if (!(await confirm({ title: { off: '封禁', on: '解封', restore: '恢复', protect: '保护', unprotect: '取消保护' }[o] || o, message: M[o], confirmText: '确定', danger: o === 'off' }))) return
  }
  try {
    const r = await post(`devices/${sub}/${o}`, body)
    pushToast(o === 'delete' ? '已放进回收站，' + day(r.purgeAt) + ' 前可以恢复' + (r.mailed ? '，已发邮件通知' : '') : o === 'restore' ? '已恢复' + (r.mailed ? '，已发邮件通知' : '') : o === 'purge' ? '已彻底删除' + (r.mailed ? '，已发邮件通知' : '') : '好了')
    load()
  } catch (e) { toastError(e, '没成功') }
}
// 6.0 第 86 项：提醒旧版本路由器升级（推送 + 给主账号发邮件）。强制更新时官网每周自动提醒；这里是马上手动提醒一次
async function remind() {
  const L = shown.value.filter(d => live(d) && !d.off)
  if (!L.length) return
  if (!(await confirm({ title: '提醒升级', message: `给这 ${L.length} 台路由器推送升级提醒，并给主账号发邮件：v2.0.2 起的告诉他「打开面板点一键更新」，更老的给升级命令。同一台 12 小时内只提醒一次。`, confirmText: '提醒' }))) return
  try {
    const r = await post('oldver', { subs: L.map(d => d.sub) })
    pushToast(`提醒了 ${r.sent} 台` + (r.skip ? `，跳过 ${r.skip} 台（12 小时内提醒过、已经是最新或很久没上线）` : ''))
    load()
  } catch (e) { toastError(e, '没提醒成功') }
}
// 一键提醒全部旧版本（用户 11/30 16:33「上面的任务再加个一键提醒」）：不用先点筛选；关了提醒的、封禁的不算
const oldAll = computed(() => devs.value.filter((d: any) => FS.old.f(d) && !d.off && !d.ovOff))
async function remindAll() {
  const L = oldAll.value, names = L.slice(0, 3).map((d: any) => d.name || d.sub).join('、') + (L.length > 3 ? ` 等 ${L.length} 台` : '')
  if (!(await confirm({ title: `提醒 ${L.length} 台旧版本升级`, message: `${names}。推送提醒并给主账号发邮件。12 小时内提醒过的跳过。`, confirmText: '提醒' }))) return
  try {
    const r = await post('oldver', { subs: L.map((d: any) => d.sub) })
    pushToast(`提醒了 ${r.sent} 台` + (r.skip ? `，跳过 ${r.skip} 台（12 小时内提醒过、已经是最新或很久没上线）` : ''))
    load()
  } catch (e) { toastError(e, '没提醒成功') }
}
async function remindOne(d: any) {
  const name = d.name || d.sub
  if (!(await confirm({ title: `提醒「${name}」升级`, message: '推送提醒并给主账号发邮件。12 小时内只提醒一次。', confirmText: '提醒' }))) return
  try {
    const r = await post('oldver', { subs: [d.sub] })
    if (r.sent) pushToast(`已提醒「${name}」升级`)
    else pushToast(`没提醒：12 小时内提醒过、已经是最新或很久没上线`)
    load()
  } catch (e) { toastError(e, '没提醒成功') }
}
async function cleanup() {
  if (!(await confirm({ title: '清理不用的路由器', message: '把 90 天没上线的路由器放进回收站？（受保护的不动；30 天内能恢复，之后自动彻底删除）', confirmText: '清理' }))) return
  try { const r = await post('cleanup'); pushToast('处理了 ' + (r.removed?.length ?? 0) + ' 台'); load() } catch (e) { toastError(e, '没成功') }
}
onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="路由器" :desc="`开通了托管服务的路由器。已开通 ${st.count} / 名额 ${st.max} 台，现在在线 ${online} 台。`">
      <Button @click="setMax">改名额上限</Button>
      <Button v-if="oldAll.length" icon="bell" @click="remindAll">提醒 {{ oldAll.length }} 台旧版本升级</Button>
      <Button icon="trash" @click="cleanup">清理 90 天没上线的</Button>
    </PageHeader>
    <div class="hub-stack">
      <div v-if="st.full || st.wait || st.waitSent" class="hub-note reveal ov-bar"><span><b>{{ st.full ? '名额满了' : '有空位' }}</b>，新用户{{ st.full ? '只能留邮箱排队' : '能注册' }}。排队 {{ st.wait || 0 }} 人<template v-if="st.waitSent">，已发过有空位邮件 {{ st.waitSent }} 人</template>。</span><Button size="sm" @click="showWait">{{ waitList ? '收起' : '看排队' }}</Button></div>
      <Panel v-if="waitList" class="reveal"><div class="hub-list"><div v-for="x in waitList" :key="x.email" class="hub-row"><div class="hub-row-main"><div class="hub-row-title">{{ x.email }}</div><p class="hub-row-meta">{{ day(x.at) }} 排队<template v-if="x.sent"> · {{ day(x.sent) }} 发了有空位邮件</template></p></div></div><EmptyState v-if="!waitList.length" title="没有人排队" /></div></Panel>
      <div v-if="st.dnsFull" class="hub-note reveal" style="border: 1px solid var(--red); color: var(--red-text)"><b>Cloudflare 子域名名额满了</b>（{{ new Date(st.dnsFull.at).toLocaleString('zh-CN', { hour12: false }) }}，当时 {{ st.dnsFull.count }} 台）。新用户开通会提示「名额已满」：彻底删除不用的路由器，或者升级 Cloudflare 套餐。</div>
      <Panel class="reveal">
        <FilterBar v-model="f" :items="fMain" :more="fMore" label="路由器筛选" style="margin-bottom: 12px">
          <TextInput v-model="q" icon="search" placeholder="搜编号、名称、型号、备注" clearable />
        </FilterBar>
        <p v-if="vdist.length" class="hub-row-meta" style="margin-top: 0; margin-bottom: 6px">各版本：<template v-for="(x, i) in vdist" :key="x.v"><b :class="x.old && 'bad'">{{ x.v === '?' ? '版本未知' : 'v' + x.v }}</b> {{ x.n }} 台<template v-if="i < vdist.length - 1"> · </template></template><template v-if="latest"> · 最新 v{{ latest }}</template></p>
        <div v-if="f !== 'bin' && vpMany.length > 1" class="hub-note ov-bar"><span>筛选出来 {{ vpMany.length }} 台</span><Button size="sm" @click="vpBatch">给这 {{ vpMany.length }} 台推版本</Button></div>
        <div v-if="f === 'old'" class="hub-note ov-bar"><span>强制更新时自动提醒这些路由器的主人：同一个版本最多 3 次（发现时、1 周后、再 2 周后），升级了或关了提醒就停。每台的提醒能在下面单独开关，也可以现在手动提醒一次。</span><Button size="sm" variant="primary" icon="bell" :disabled="!shown.some(d => live(d) && !d.off)" @click="remind">提醒升级</Button></div>
        <p v-if="f === 'bin'" class="hub-row-meta">回收站：网址已停用，隧道和数据都还在，随时可以恢复；到期自动彻底删除。</p>
        <div class="hub-list">
          <div v-for="d in shown" :key="d.sub" class="hub-row">
            <div class="hub-row-main">
              <div class="hub-row-title">{{ d.offWhy === 'deleted' ? '🗑 ' : '' }}{{ d.name || d.sub }} <code>{{ d.sub }}</code>
                <Tag v-if="d.prot" tone="ok">受保护</Tag>
                <Tag v-if="live(d) && !d.off" :tone="isOn(d.live) ? 'ok' : 'neutral'" dot>{{ onText(d.live, d.last) }}</Tag>
                <Tag v-if="d.ver" :tone="latest && vNewer(latest, d.ver) ? 'danger' : 'neutral'">v{{ hotVer(d.ver, d.hot) }}{{ latest && vNewer(latest, d.ver) ? ' · 旧版' : '' }}</Tag>
                <Tag v-else-if="live(d) && d.seen" tone="danger">版本未知 · 很旧</Tag>
                <Tag v-if="d.off && d.offWhy !== 'deleted'" tone="danger" dot>{{ d.offWhy === 'exp' ? '到期暂停' : '已封禁' }}</Tag>
                <Tag v-if="d.hotPin" tone="danger">固定在 {{ hotOne(d.hotPin.base, d.hotPin.n) }}</Tag>
                <Tag v-if="vpShow(d)" :tone="VP_TONE[d.vp.st]">推了 v{{ d.vp.ver }}{{ d.vp.ch === 'beta' ? ' 尝鲜版' : '' }} · {{ VP_ST[d.vp.st] }}</Tag>
                <Tag v-if="d.ed === 'local'" tone="info">本地版</Tag>
                <Tag v-else-if="d.ed === 'noai'" tone="neutral">纯面板版（旧）</Tag>
                <Tag v-if="d.edFail && Date.now() - d.edFail.at < 7 * 864e5" tone="danger">切换版本失败</Tag>
                <Tag v-if="d.fc > 0" tone="warn">面板文件改过 {{ d.fc }} 个</Tag>
              </div>
              <div v-if="d.offWhy === 'deleted'" class="hub-row-meta">{{ day(d.delAt) }} {{ d.delWhy === 'idle' ? '因为 90 天没上线被放进回收站' : '删除' }} · <b class="bad">{{ day(d.purgeAt) }} 彻底删除</b> · {{ (d.users || []).length }} 个账号</div>
              <div v-else class="hub-row-meta">{{ status(d) }} · {{ d.exp ? '到期 ' + day(d.exp) : '不限期' }}{{ d.renewed ? ' · 续过期' : d.exp ? ' · 试用' : '' }} · {{ d.model || '未知型号' }} · {{ day(d.created) }} 开通 · {{ (d.users || []).length }} 个账号{{ d.owner ? '' : (d.users || []).length > 1 ? '（还没选主账号）' : '' }} · 邀请码 {{ d.invite || '—' }}{{ d.ov ? ` · 提醒过升级 ${d.ov.n || 1} 次（最近 ${ago(d.ov.at)}）` : '' }}{{ d.ovOff ? ' · 升级提醒已关' : '' }}</div>
              <div v-if="d.edFail && Date.now() - d.edFail.at < 7 * 864e5" class="hub-note">换成{{ d.edFail.to === 'ai' ? ' AI 版' : ED_NAME[d.edFail.to] || d.edFail.to }}失败（{{ ED_STEP[d.edFail.step] || d.edFail.step }}，{{ ago(d.edFail.at) }}）：{{ d.edFail.why || '没说原因' }}。已自动退回原来的版本</div>
              <div v-if="d.anote" class="hub-note">📝 {{ d.anote }}</div>
              <div v-if="vpShow(d) && d.vp.note" class="hub-note">推送说明：{{ d.vp.note }}</div>
              <div v-if="vpShow(d) && d.vp.st === 'fail' && d.vp.why" class="hub-note" style="color: var(--red-text)">没装成：{{ d.vp.why }}</div>
            </div>
            <div class="hub-row-acts dev-acts">
              <template v-if="d.offWhy === 'deleted'"><Button size="sm" variant="primary" @click="op(d, 'restore')">恢复</Button><Button size="sm" variant="danger" @click="op(d, 'purge')">彻底删除</Button></template>
              <template v-else>
                <Button v-if="d.exp && d.state === 'ok'" size="sm" variant="primary" @click="op(d, 'extend')">加天数</Button>
                <Button size="sm" @click="det = { sub: d.sub, name: d.name || d.sub }">详细信息</Button>
                <Button v-if="d.state === 'ok'" size="sm" @click="fam = { sub: d.sub, name: d.name || d.sub }">账号和权限</Button>
                <MoreMenu :items="moreOf(d)" />
              </template>
            </div>
          </div>
          <EmptyState v-if="!loading && !shown.length" title="没有" icon="router" />
        </div>
      </Panel>
    </div>
    <FamDrawer :sub="fam.sub" :name="fam.name" @close="fam = { sub: '', name: '' }" @changed="load" />
    <DevDrawer :sub="det.sub" :name="det.name" @close="det = { sub: '', name: '' }" />
  </div>
</template>

<style scoped>
/* 「旧版本」上面的提醒条：文字在左、按钮在右；窄屏放不下时按钮换到下一行 */
.ov-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; margin-bottom: 6px; }
.ov-bar > span { flex: 1 1 220px; min-width: 0; }
</style>
