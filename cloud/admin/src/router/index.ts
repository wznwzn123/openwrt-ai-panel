import { backLayer } from '@/composables/back' // 要最先引入：比路由早一步记下「按了返回」
import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'
import { setUnauthorizedHandler } from '@/api'
import { authed, clearSession, dropTfa, navGroups } from '@/composables/auth'
import { pushToast } from '@/composables/toast'
import { APP } from '@/data'
import AppShell from '@/components/layout/AppShell.vue'

/* 页面：按区分类（菜单在 composables/auth.ts 的 navGroups 里） */
const PAGES: Record<string, () => Promise<any>> = {
  dashboard: () => import('@/views/Dashboard.vue'),
  chat: () => import('@/views/Chat.vue'),
  feedback: () => import('@/views/Feedback.vue'),
  kaguya: () => import('@/views/Kaguya.vue'),
  ann: () => import('@/views/Ann.vue'),
  faq: () => import('@/views/Faq.vue'),
  status: () => import('@/views/Status.vue'),
  devices: () => import('@/views/Devices.vue'),
  wdstats: () => import('@/views/WdStats.vue'),
  openstats: () => import('@/views/OpenStats.vue'),
  users: () => import('@/views/Users.vue'),
  compat: () => import('@/views/Compat.vue'),
  hot: () => import('@/views/Hot.vue'),
  applications: () => import('@/views/Applications.vue'),
  invites: () => import('@/views/Invites.vue'),
  renewals: () => import('@/views/Renewals.vue'),
  visits: () => import('@/views/Visits.vue'),
  logins: () => import('@/views/Logins.vue'),
  oplog: () => import('@/views/OpLog.vue'),
  mails: () => import('@/views/Mails.vue'),
  errors: () => import('@/views/Errors.vue'),
  settings: () => import('@/views/Settings.vue'),
}
const children: RouteRecordRaw[] = []
for (const g of navGroups.value) for (const it of g.items) children.push({ path: it.path.slice(1), name: it.key, component: PAGES[it.key], meta: { title: it.label, group: g.single ? undefined : g.label } })
children.push({ path: 'users/:uid', name: 'user-detail', component: () => import('@/views/UserDetail.vue'), meta: { title: '账号详情', group: '用户与路由器' } })
children.push({ path: '', redirect: '/dashboard' })
children.push({ path: ':pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFound.vue'), meta: { title: '页面不存在' } })

const router = createRouter({
  // 用 # 地址：整个后台就是 /admin 一个页面，刷新不会 404
  history: createWebHashHistory(),
  routes: [
    { path: '/login', name: 'login', component: () => import('@/views/Login.vue'), meta: { public: true, title: '登录' } },
    { path: '/', name: 'root', component: AppShell, children },
  ],
})

router.beforeEach((to) => {
  // 按返回时开着弹窗：先关弹窗，不跳页面（第 68 项）
  const b = backLayer()
  if (b === 'form') { pushToast('这个窗口里的内容还没保存：先点「保存」或「取消」', 'info'); return false }
  if (b === 'closed') return false
  if (to.meta.public) return authed.value && to.name === 'login' ? { path: '/' } : true
  if (!authed.value) return { name: 'login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : undefined }
  return true
})
router.afterEach((to) => { document.title = to.meta.title ? `${to.meta.title} · ${APP.shortName}` : APP.shortName })

setUnauthorizedHandler((need2fa) => {
  if (!authed.value) return
  const back = router.currentRoute.value.fullPath
  if (need2fa) { dropTfa(); pushToast('两步验证过期了，输一次验证码', 'info') }
  else { clearSession(); pushToast('管理员密钥不对，请重新登录', 'danger') }
  router.replace({ name: 'login', query: back && back !== '/' && !back.startsWith('/login') ? { redirect: back } : undefined })
})

export default router
