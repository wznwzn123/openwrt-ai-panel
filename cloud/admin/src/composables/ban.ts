import { post } from '@/api'
import { ask } from './ask'
import { confirm } from './confirm'
import { pushToast, toastError } from './toast'

/* 封禁、解封账号（第 46 项，用户 12/27）：账号页和问题反馈页共用。
   own = 名下能一起封禁的路由器数；fb = 他的反馈数（从反馈页来才给）。都默认勾上，每次能去掉 */
export async function banAcct(u: { uid: string; email: string; own?: number; fb?: number }): Promise<boolean> {
  const checks = [...(u.own ? [{ k: 'devs', label: `同时封禁名下 ${u.own} 台路由器`, value: true }] : []), ...(u.fb ? [{ k: 'fb', label: `同时删除他的 ${u.fb} 条反馈`, value: true }] : [])]
  const v = await ask({ title: '封禁 ' + u.email, message: '官网和面板都会退出\n解封前无法登录', input: { label: '原因（会写进操作记录和发给他的邮件）', required: '要写一句原因', multiline: true, maxlength: 200 }, checks, confirmText: '封禁', danger: true })
  if (!v) return false
  try {
    const r = await post(`famuser/${u.uid}/ban`, { why: v.value, devs: !!v.checks.devs, fb: !!v.checks.fb })
    pushToast(r.bad ? `已封禁 ${r.bad} 台路由器封禁失败` : '已封禁', r.bad ? 'danger' : 'ok')
    return true
  } catch (e) { toastError(e, '没成功'); return false }
}
export async function unbanAcct(u: { uid: string; email: string }, withDevs: boolean): Promise<boolean> {
  if (!(await confirm({ title: '解封 ' + u.email, message: '恢复登录' + (withDevs ? '\n一起封禁的路由器同时解封' : ''), confirmText: '解封' }))) return false
  try {
    const r = await post(`famuser/${u.uid}/unban`)
    pushToast(r.bad ? `已解封 ${r.bad} 台路由器解封失败` : '已解封', r.bad ? 'danger' : 'ok')
    return true
  } catch (e) { toastError(e, '没成功'); return false }
}
