<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/ui/PageHeader.vue'
import Panel from '@/components/ui/Panel.vue'
import Button from '@/components/ui/Button.vue'
import Tag from '@/components/ui/Tag.vue'
import TextInput from '@/components/ui/TextInput.vue'
import FilterBar from '@/components/ui/FilterBar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { get, post, type LoginRow } from '@/api'
import { ask } from '@/composables/ask'
import { banAcct, unbanAcct } from '@/composables/ban'
import { confirm } from '@/composables/confirm'
import { pushToast, toastError } from '@/composables/toast'
import { ago, day } from '@/utils/fmt'

/* 账号：官网注册的账号。最近一次登录的 IP 和地点从登录记录里来。删除先进回收站 */
const router = useRouter()
const users = ref<any[]>([])
const lastIp = ref<Record<string, LoginRow>>({})
const trashDays = ref(30)
const loading = ref(true)
const q = ref('')
const f = ref<'live' | 'ban' | 'bin'>('live')
const hit = (u: any) => { const k = q.value.trim().toLowerCase(); return !k || [u.email, ...u.devs.map((x: any) => x.name + ' ' + x.sub)].join(' ').toLowerCase().includes(k) }
const grp = (u: any) => (u.deleted ? 'bin' : u.ban ? 'ban' : 'live')
const cnt = (k: string) => users.value.filter((u) => grp(u) === k).length
const shown = computed(() => users.value.filter(u => grp(u) === f.value && hit(u)).sort((a, b) => f.value === 'bin' ? a.purgeAt - b.purgeAt : (b.lastAt || b.created || 0) - (a.lastAt || a.created || 0)))
async function load() {
  try {
    const [r, l] = await Promise.all([get('users'), get<{ list: LoginRow[] }>('logins').catch(() => ({ list: [] as LoginRow[] }))])
    users.value = r.list; trashDays.value = r.trashDays || 30
    const m: Record<string, LoginRow> = {}
    for (const x of l.list) if (x.ok && x.k !== 'admin' && !m[x.who]) m[x.who] = x
    lastIp.value = m
  } catch (e) { toastError(e, '账号读不出来') } finally { loading.value = false }
}
async function op(u: any, o: 'delete' | 'restore' | 'purge') {
  let body: any
  if (o === 'restore') { if (!(await confirm({ title: '恢复账号', message: `恢复账号 ${u.email}？原来绑定的路由器会重新绑定回来。`, confirmText: '恢复' }))) return }
  else {
    const v = await ask({ title: (o === 'delete' ? '删除账号 ' : '彻底删除账号 ') + u.email, message: o === 'delete' ? `先放进回收站：马上登录不了，绑定的 ${u.devs.length} 台路由器解除绑定（路由器本身不动，照常能用）。${trashDays.value} 天内可以恢复，之后自动彻底删除。` : '账号记录全部删掉，不能恢复。他想再用要重新注册、重新绑定路由器。', match: u.email, matchLabel: '输入邮箱', confirmText: o === 'delete' ? '放进回收站' : '彻底删除', danger: true })
    if (!v) return
    body = { confirm: v.value.toLowerCase() }
  }
  try { const r = await post(`users/${u.uid}/${o}`, body); pushToast(o === 'delete' ? '已放进回收站，' + day(r.purgeAt) + ' 前可以恢复' : o === 'restore' ? '已恢复，重新绑定了 ' + r.devs + ' 台路由器' : '已彻底删除'); load() } catch (e) { toastError(e, '没成功') }
}
// 账号丢了 / 被盗：让他所有设备退出；本人邮箱不能用了：改登录邮箱（确认是本人以后）。都要写原因，会发邮件
async function acct(u: any, o: 'kick' | 'email' | 'totp_off') {
  let email = ''
  if (o === 'email') {
    const e = await ask({ title: '改登录邮箱：' + u.email, message: '先确认对方是本人（比如他用原来的邮箱联系过你，或者能说出绑定的路由器）。改了以后旧邮箱登录不了，他要用新邮箱在官网「忘记密码」里重设密码；所有设备都会退出。新旧两个邮箱都会收到通知。', input: { label: '新的登录邮箱', placeholder: 'name@example.com', required: '要填新邮箱' }, confirmText: '下一步' })
    if (!e) return
    email = e.value.trim()
  }
  const v = await ask({ title: o === 'kick' ? '让 ' + u.email + ' 所有设备退出' : o === 'totp_off' ? '关掉 ' + u.email + ' 的两步验证' : '把登录邮箱改成 ' + email, message: o === 'kick' ? '官网要重新登录（新设备要收邮箱验证码），各台路由器面板要从官网重新打开。会发邮件告诉他。' : o === 'totp_off' ? '只在他验证器和备用恢复码都丢了时用。先确认对方是本人（比如用注册邮箱联系过你，并且能说出绑定的路由器）。关掉以后新设备登录只要密码和邮箱验证码，会发邮件告诉他。' : '确认修改？', input: { label: '原因（会写进操作记录和发给他的邮件）', required: '要写一句原因', multiline: true, maxlength: 200 }, confirmText: o === 'kick' ? '全部退出' : '改邮箱', danger: true })
  if (!v) return
  try { await post(`famuser/${u.uid}/${o}`, { why: v.value, email }); pushToast(o === 'kick' ? '已让他所有设备退出，已发邮件' : o === 'totp_off' ? '两步验证已关掉，已发邮件' : '登录邮箱改好了，已发邮件到新旧两个邮箱'); load() } catch (e) { toastError(e, '没成功') }
}
// 第 46 项（用户 12/27）：封禁账号。名下的路由器每次自己勾，默认勾上；解封时一起封禁的同时解封
const ban = async (u: any) => { if (await banAcct({ uid: u.uid, email: u.email, own: u.devs.filter((x: any) => x.own).length })) load() }
const unban = async (u: any) => { if (await unbanAcct(u, u.devs.some((x: any) => x.bw))) load() }
const devs = (u: any) => (u.devs.length ? u.devs.map((x: any) => x.name + (x.gone ? '（已删除）' : '')).join('、') : '没有绑定路由器')
onMounted(load)
</script>

<template>
  <div class="page">
    <PageHeader title="账号" :desc="`官网注册的账号，共 ${users.filter(u => !u.deleted).length} 个。最近登录的 IP 来自登录记录（留 90 天）。`" />
    <Panel class="reveal">
      <FilterBar :model-value="f" :items="[{ k: 'live', n: '正常', c: cnt('live') }, { k: 'ban', n: '已封禁', c: cnt('ban') }, { k: 'bin', n: '回收站', c: cnt('bin') }]" label="账号筛选" style="margin-bottom: 12px" @update:model-value="(v) => (f = v as typeof f)">
        <TextInput v-model="q" icon="search" placeholder="搜邮箱、路由器" clearable />
      </FilterBar>
      <div class="hub-list">
        <div v-for="u in shown" :key="u.uid" class="hub-row">
          <div class="hub-row-main">
            <div class="hub-row-title">{{ u.deleted ? '🗑 ' : '' }}{{ u.email }}<Tag v-if="u.admin" tone="ok">管理员</Tag><Tag v-if="u.ban" tone="danger" dot>已封禁</Tag><Tag v-if="!u.verified && !u.deleted" tone="neutral">邮箱没验证</Tag><Tag v-if="u.totp && !u.deleted" tone="ok">两步验证</Tag></div>
            <div v-if="u.deleted" class="hub-row-meta">{{ day(u.delAt) }} {{ u.delWhy === 'self' ? '自己注销' : '被删除' }} · <b class="bad">{{ day(u.purgeAt) }} 彻底删除</b></div>
            <div v-else class="hub-row-meta">{{ day(u.created) }} 注册 · 最近登录 {{ u.lastAt ? ago(u.lastAt) : '—' }}<template v-if="lastIp[u.email]"> · IP <b class="mono" style="cursor: pointer" @click="router.push({ path: '/logins', query: { q: lastIp[u.email].ip } })">{{ lastIp[u.email].ip }}</b>（{{ lastIp[u.email].place || '未知地点' }} · {{ lastIp[u.email].ua || '未知设备' }}）</template></div>
            <div v-if="u.ban && !u.deleted" class="hub-row-meta">{{ day(u.ban.at) }} 封禁 · {{ u.ban.why }}</div>
            <div class="hub-row-meta">{{ u.deleted ? '原来的路由器' : '路由器' }}：{{ devs(u) }}</div>
          </div>
          <div class="hub-row-acts">
            <template v-if="u.deleted"><Button size="sm" @click="router.push('/users/' + u.uid)">全部记录</Button><Button size="sm" variant="primary" @click="op(u, 'restore')">恢复</Button><Button size="sm" variant="danger" @click="op(u, 'purge')">彻底删除</Button></template>
            <template v-else><Button size="sm" variant="primary" @click="router.push('/users/' + u.uid)">全部记录</Button><Button size="sm" @click="router.push({ path: '/logins', query: { q: u.email } })">登录记录</Button><Button size="sm" @click="acct(u, 'kick')">所有设备退出</Button><Button size="sm" @click="acct(u, 'email')">改登录邮箱</Button><Button v-if="u.totp" size="sm" @click="acct(u, 'totp_off')">关两步验证</Button><Button v-if="!u.admin" size="sm" :variant="u.ban ? 'primary' : 'secondary'" @click="u.ban ? unban(u) : ban(u)">{{ u.ban ? '解封' : '封禁' }}</Button><Button v-if="!u.admin" size="sm" variant="ghost" @click="op(u, 'delete')">删除</Button></template>
          </div>
        </div>
        <EmptyState v-if="!loading && !shown.length" title="没有账号" icon="users" />
      </div>
    </Panel>
  </div>
</template>
