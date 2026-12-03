<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Icon from '@/components/Icon.vue'
import Button from '@/components/ui/Button.vue'
import Field from '@/components/ui/Field.vue'
import TextInput from '@/components/ui/TextInput.vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import { ApiError, adminKey, keyRemembered } from '@/api'
import { clearSession, login, tfaAgain } from '@/composables/auth'
import { EASE, afterTwoFrames, gsap, motionSkipped, prefersReducedMotion, trackGlow } from '@/composables/motion'
import { required, validate } from '@/utils/validate'
import { APP } from '@/data'

const router = useRouter()
const route = useRoute()

// 两步验证的通行证过期了（tfaAgain）：密钥还记着，不用再输，只要验证码；「记住」照上次的勾法（12/03）
const keyKept = ref(tfaAgain.value && !!adminKey.get())
const form = reactive({ key: keyKept.value ? adminKey.get() : '', code: '' })
// 开了两步验证：密钥对了以后再要手机上的验证码
const need2fa = ref(keyKept.value)
const errors = ref<Partial<Record<keyof typeof form, string>>>({})
const remember = ref(keyKept.value ? keyRemembered() : false)
const keyFx = ref(false) // 从「密钥已记住」换回密钥框时才淡入（第一次打开登录页有自己的开场动画）
// 不用记着的密钥了：换一个输。表单高度从旧的平滑过渡到新的（不一下子顶开），新出来的密钥框从下面 5 像素淡入
function forgetKey() {
  const f = root.value?.querySelector<HTMLElement>('.login-form'), h0 = f?.offsetHeight || 0
  clearSession(); tfaAgain.value = false
  keyFx.value = true; keyKept.value = false; need2fa.value = false; remember.value = false; form.key = ''; form.code = ''; errors.value = {}; formError.value = ''
  // 要在改完状态以后再等下一帧：先登记 nextTick 的话，量的是还没更新的高度
  nextTick(() => {
    if (!f || prefersReducedMotion() || !f.animate) return
    const h1 = f.offsetHeight
    if (Math.abs(h1 - h0) > 2) f.animate([{ height: h0 + 'px', overflow: 'hidden' }, { height: h1 + 'px', overflow: 'hidden' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' })
  })
  nextTick(() => root.value?.querySelector<HTMLInputElement>('input[type=password]')?.focus())
}
const submitting = ref(false)
const formError = ref('')
const root = ref<HTMLElement | null>(null)
const card = ref<HTMLElement | null>(null)
const succeeded = ref(false)

/* ── 左侧仪表：实时时钟（秒针刻度逐格推进）与服务健康 ── */
const now = ref(new Date())
const health = ref<{ ok: boolean; latency: number | null }>({ ok: false, latency: null })
const clock = computed(() => now.value.toTimeString().slice(0, 8))
const dateLine = computed(() => {
  const d = now.value
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} · ${'SUN MON TUE WED THU FRI SAT'.split(' ')[d.getDay()]}`
})
const TICKS = Array.from({ length: 60 }, (_, i) => {
  const a = (i / 60) * Math.PI * 2 - Math.PI / 2
  const major = i % 5 === 0
  return { i, x1: 50 + Math.cos(a) * (major ? 40 : 43), y1: 50 + Math.sin(a) * (major ? 40 : 43), x2: 50 + Math.cos(a) * 47, y2: 50 + Math.sin(a) * 47, major }
})
let clockTimer = 0

async function probeHealth() {
  const start = performance.now()
  try {
    const res = await fetch('/api/ping', { cache: 'no-store' })
    health.value = { ok: res.ok, latency: Math.round(performance.now() - start) }
  } catch {
    health.value = { ok: false, latency: null }
  }
}

/* ── 登录卡随指针轻倾（≤ 4°），离开回正；只在可悬停设备上启用 ── */
let tiltX: ((v: number) => void) | null = null
let tiltY: ((v: number) => void) | null = null
function onTilt(event: PointerEvent) {
  if (!card.value || !tiltX || !tiltY || motionSkipped()) return
  const r = card.value.getBoundingClientRect()
  const px = (event.clientX - r.left) / r.width - 0.5
  const py = (event.clientY - r.top) / r.height - 0.5
  tiltY(Math.max(-1, Math.min(1, px * 2)) * 4)
  tiltX(Math.max(-1, Math.min(1, py * 2)) * -3)
}
function resetTilt() {
  tiltX?.(0)
  tiltY?.(0)
}

/* ── 登录成功三拍：按钮收拢成圆（放）→ 对勾圆环描出（结）→ 进入外壳 ── */
async function playSuccess() {
  succeeded.value = true
  await nextTick()
  const orb = card.value?.querySelector<HTMLElement>('.success-orb')
  if (!orb || motionSkipped()) return
  const ring = orb.querySelector<SVGCircleElement>('circle')
  const check = orb.querySelector<SVGPathElement>('path')
  await new Promise<void>((resolve) => {
    const tl = gsap.timeline({ onComplete: resolve })
    tl.fromTo(orb, { width: orb.parentElement!.clientWidth }, { width: 46, duration: 0.42, ease: EASE.swap })
    if (ring) tl.fromTo(ring, { strokeDashoffset: 126 }, { strokeDashoffset: 0, duration: 0.5, ease: EASE.reveal }, '-=0.08')
    if (check) tl.fromTo(check, { strokeDashoffset: 24 }, { strokeDashoffset: 0, duration: 0.32, ease: EASE.settle }, '-=0.22')
    tl.to(orb, { scale: 1.06, duration: 0.16, ease: 'power1.out' }).to(orb, { scale: 1, duration: 0.3, ease: EASE.settle })
  })
}

const CAPABILITIES = [
  { icon: 'chat', title: '实时对话', desc: '用户在面板里留言，这里实时回复' },
  { icon: 'router', title: '路由器与账号', desc: '开通、续期、封禁、回收站' },
  { icon: 'chart', title: '统计', desc: '访问次数、访客、登录 IP' },
  { icon: 'log', title: '各类日志', desc: '登录、操作、邮件、出错记录' },
]

async function submit() {
  formError.value = ''
  errors.value = validate(form, { key: [required('请输入管理员密钥')] })
  if (Object.keys(errors.value).length) return
  submitting.value = true
  try {
    if (need2fa.value && !/^\d{6}$/.test(form.code.trim())) { errors.value = { code: '输入手机验证码 App 里的 6 位数字' }; return }
    await login(form.key.trim(), remember.value, need2fa.value ? form.code.trim() : '')
    await playSuccess()
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'
    const failure = await router.replace(redirect)
    // 进入外壳的导航被取消（如菜单加载期间会话过期）时仍停在登录页：恢复登录按钮
    if (failure || router.currentRoute.value.name === 'login') succeeded.value = false
  } catch (error) {
    succeeded.value = false
    if (error instanceof ApiError && error.need2fa) {
      if (need2fa.value) formError.value = '验证码不对：看看手机上的时间准不准，或者等下一个验证码'
      need2fa.value = true
      await nextTick()
      root.value?.querySelector<HTMLInputElement>('.code-field input')?.focus()
    } else {
      // 记着的密钥本身不对了（比如换过 ADMIN_KEY）：删掉、出密钥框
      if (keyKept.value && error instanceof ApiError && error.status === 401) forgetKey()
      formError.value = error instanceof ApiError ? (error.status === 401 ? '管理员密钥不对' : error.message) : '登录失败，请稍后重试'
    }
  } finally {
    submitting.value = false
  }
}

/* ── 一次性开场：本次会话只播一次；任意点击或按键快进而不是硬切 ── */
const INTRO_KEY = 'scaffold.login-intro'
let intro: gsap.core.Timeline | null = null
const fastForward = () => intro?.timeScale(6)

function playIntro() {
  const el = root.value
  if (!el) return
  let seen = false
  try { seen = sessionStorage.getItem(INTRO_KEY) === '1' } catch { /* 忽略 */ }
  if (prefersReducedMotion() || document.hidden) {
    el.classList.add('is-entrance-ready')
    return
  }
  const q = (s: string) => el.querySelectorAll(s)
  intro = gsap.timeline({ paused: true, onComplete: () => { intro = null } })
  intro.set(['.login-brand', '.hero-line', '.cap-item', '.login-card', '.login-plate', '.login-dial'].flatMap(s => [...q(s)]), { opacity: 0, y: 16 })
  intro.set(q('.dial-tick'), { opacity: 0.15 })
  intro.add(() => el.classList.add('is-entrance-ready'))
  // 先对焦品牌 → 标题逐行落定 → 能力逐条接通 → 登录卡交付
  intro.to(q('.login-brand'), { opacity: 1, y: 0, duration: 0.7, ease: EASE.reveal }, 0)
  intro.to(q('.hero-line'), { opacity: 1, y: 0, duration: 0.9, ease: EASE.reveal, stagger: 0.08 }, 0.12)
  intro.to(q('.login-dial'), { opacity: 1, y: 0, duration: 0.9, ease: EASE.reveal }, 0.2)
  intro.to(q('.dial-tick'), { opacity: 1, duration: 0.3, ease: 'power1.out', stagger: { each: 0.008, from: 'start' } }, 0.3)
  intro.to(q('.cap-item'), { opacity: 1, y: 0, duration: 0.7, ease: EASE.reveal, stagger: { each: 0.06, from: 'start' } }, 0.36)
  intro.to(q('.login-plate'), { opacity: 1, y: 0, duration: 0.7, ease: EASE.reveal, stagger: 0.08 }, 0.5)
  intro.to(q('.login-card'), { opacity: 1, y: 0, duration: 0.8, ease: EASE.glide }, 0.22)
  intro.add(() => gsap.set(el.querySelectorAll('.login-brand, .hero-line, .cap-item, .login-plate, .login-dial'), { clearProps: 'transform' }))
  if (seen) intro.timeScale(2.4)
  try { sessionStorage.setItem(INTRO_KEY, '1') } catch { /* 忽略 */ }
  afterTwoFrames(() => intro?.play(0))
}

// 页面被切到后台时直接走完编排，避免停在隐藏帧
function onVisibility() {
  if (document.hidden && intro) intro.progress(1, false)
}

onMounted(() => {
  probeHealth()
  clockTimer = window.setInterval(() => { if (!document.hidden) now.value = new Date() }, 1000)
  if (card.value && window.matchMedia('(hover: hover)').matches) {
    tiltX = gsap.quickTo(card.value, 'rotationX', { duration: 0.6, ease: 'power3.out' })
    tiltY = gsap.quickTo(card.value, 'rotationY', { duration: 0.6, ease: 'power3.out' })
  }
  playIntro()
  if (keyKept.value) nextTick(() => root.value?.querySelector<HTMLInputElement>('.code-field input')?.focus({ preventScroll: true }))
  window.addEventListener('pointerdown', fastForward, { once: true })
  window.addEventListener('keydown', fastForward, { once: true })
  document.addEventListener('visibilitychange', onVisibility)
})
onBeforeUnmount(() => {
  window.clearInterval(clockTimer)
  window.removeEventListener('pointerdown', fastForward)
  window.removeEventListener('keydown', fastForward)
  document.removeEventListener('visibilitychange', onVisibility)
  intro?.kill()
})
</script>

<template>
  <div ref="root" class="login">
    <!-- 左：全幅深色画布 + 浮动玻璃面板 -->
    <section class="login-canvas" aria-label="系统介绍">
      <div class="canvas-grid" aria-hidden="true" />
      <div class="canvas-glow" aria-hidden="true" />
      <div class="login-brand">
        <span class="brand-mark hub-logo" aria-hidden="true"><svg viewBox="0 0 100 100" width="34" height="34"><rect width="100" height="100" rx="22.5" fill="#101C40"/><path d="M41.91 24.45A29 29 0 1 0 75.55 58.09A24 24 0 0 1 41.91 24.45Z" fill="#F4F1EA"/><path d="M62.6 21.4A17 17 0 0 1 78.6 37.4" stroke="#FFB547" stroke-width="4" stroke-linecap="round" fill="none"/><circle cx="63" cy="37" r="7" fill="#FFB547"/></svg></span>
        <div>
          <div class="brand-name">{{ APP.name }}</div>
          <div class="brand-sub">{{ APP.subtitle }}</div>
        </div>
      </div>

      <div class="canvas-main">
        <div class="canvas-copy">
          <span class="eyebrow hero-line">托管服务 · {{ APP.version }}</span>
          <h1 class="login-title">
            <span class="hero-line">路由器面板，</span>
            <span class="hero-line">管理后台。</span>
          </h1>
          <p class="login-lead hero-line">用户的留言、反馈、路由器、账号、统计和各类日志都在这里；数据只在自己的 Cloudflare 里。</p>
        </div>

        <!-- 实时时钟：秒针对应的刻度点亮，逐秒推进（导 Conduct） -->
        <div class="login-dial" aria-hidden="true">
          <svg viewBox="0 0 100 100">
            <line
              v-for="t in TICKS"
              :key="t.i"
              :class="['dial-tick', { 'is-major': t.major, 'is-on': t.i <= now.getSeconds() }]"
              :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2"
            />
          </svg>
          <div class="dial-center">
            <span class="dial-time tnum">{{ clock }}</span>
            <span class="dial-date">{{ dateLine }}</span>
          </div>
        </div>
      </div>

      <div class="canvas-plates">
        <div class="login-plate is-health">
          <span class="eyebrow">服务状态</span>
          <span :class="['health-dot', { 'is-ok': health.ok }]" aria-hidden="true" />
          <b>{{ health.ok ? '运行正常' : health.latency === null ? '连接中断' : '状态异常' }}</b>
          <span class="tnum plate-sub">{{ health.latency === null ? '—' : `${health.latency} ms` }}</span>
        </div>
        <ul class="login-plate cap-list">
          <li v-for="cap in CAPABILITIES" :key="cap.title" class="cap-item">
            <span class="cap-ico"><Icon :name="cap.icon" :size="16" /></span>
            <span>
              <span class="cap-title">{{ cap.title }}</span>
              <span class="cap-desc">{{ cap.desc }}</span>
            </span>
          </li>
        </ul>
      </div>
      <div class="login-foot">管理页只允许加载本站的文件，不连任何第三方</div>
    </section>

    <!-- 右：登录卡 -->
    <section class="login-side" @pointermove="onTilt" @pointerleave="resetTilt">
      <div ref="card" class="login-card m-float m-glow" role="region" aria-labelledby="login-heading" @pointermove="trackGlow">
        <span class="glow-layer" aria-hidden="true" />
        <div class="login-card-inner">
          <span class="eyebrow">管理员登录</span>
          <h2 id="login-heading" class="login-card-title">登录</h2>
          <p class="login-card-sub">{{ keyKept ? '两步验证过期了，输一次验证码' : '输入部署时设置的管理员密钥（ADMIN_KEY）' }}</p>

          <form class="login-form" novalidate @submit.prevent="submit">
            <Field v-if="!keyKept" :class="{ 'fx-in': keyFx }" label="管理员密钥" :error="errors.key">
              <TextInput v-model="form.key" type="password" icon="key" placeholder="请输入管理员密钥" autocomplete="current-password" :invalid="!!errors.key" />
            </Field>
            <div v-else class="key-kept"><Icon name="key" :size="15" /><span>密钥已记住</span><Button size="sm" variant="secondary" @click="forgetKey">换密钥</Button></div>
            <Field v-if="need2fa" class="code-field" label="两步验证码" :error="errors.code" hint="打开手机上的验证码 App（比如 Google Authenticator），输入「路由器托管服务」那一行的 6 位数字">
              <TextInput v-model="form.code" icon="shield" inputmode="numeric" :maxlength="6" placeholder="6 位数字" autocomplete="one-time-code" :invalid="!!errors.code" />
            </Field>
            <div class="login-options">
              <Checkbox v-model="remember" label="在这台设备上记住（公用电脑别勾）" />
            </div>
            <p v-if="formError" class="login-error" role="alert"><Icon name="alert" :size="15" />{{ formError }}</p>
            <div class="login-submit-slot">
              <Button v-if="!succeeded" type="submit" variant="primary" block :loading="submitting" class="login-submit">登录</Button>
              <div v-else class="success-orb" role="status" aria-label="登录成功，正在进入">
                <svg width="30" height="30" viewBox="0 0 46 46" aria-hidden="true">
                  <circle cx="23" cy="23" r="20" stroke-dasharray="126" />
                  <path d="m15 23.5 5.5 5.5L31.5 18" stroke-dasharray="24" />
                </svg>
              </div>
            </div>
          </form>
        </div>
      </div>
    </section>
  </div>
</template>
