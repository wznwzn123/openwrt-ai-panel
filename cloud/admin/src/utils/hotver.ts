// 第 42 项：从 7.1.1 起补丁写成版本号最后一位（7.1.1 的第 1 个补丁 = 7.1.2），更早的写 V 几。跟 cloud/hotver.js 一模一样，改了要一起改（cloud/test/test_hotver.mjs 核对）
// 打进正式版安装包的补丁：7.1.1 的前 3 个都显示 7.1.1，第 4 个写 7.1.2
export const HOT_IN: Record<string, number> = { '7.1.1': 3 }
export const hotIn = (v: any) => HOT_IN[String(v || '').replace(/^v/, '')] || 0
const seg = (v: any) => String(v || '').replace(/^v/, '').split('.').map((x) => +x || 0)
export const hotNew = (v: any) => { const [a, b, c] = seg(v); return a !== 7 ? a > 7 : b !== 1 ? b > 1 : c >= 1 }
export function hotVer(base: any, n?: any): string {
  const b = String(base || '').replace(/^v/, ''), k = Math.floor(+n) || 0
  if (k <= 0) return b
  if (!hotNew(b)) return b + ' V' + k
  const s = seg(b), i = hotIn(b); return s[0] + '.' + s[1] + '.' + ((s[2] || 0) + (k > i ? k - i : 0))
}
export const hotOne = (base: any, n: any) => (hotNew(base) ? 'v' + hotVer(base, n) + (+n > hotIn(base) ? '' : +n > 0 ? ' 补丁 ' + +n : ' 正式版') : 'V' + (+n || 0))
// 退回补丁的选项和输入框（打进安装包的最后那个就是正式版，比它早的不列）：新的写版本号，老的写 V 几。输入的认成第几个补丁，认不出是 -1
export const pinChips = (base: any, ns: number[]) => ns.filter((n) => n >= hotIn(base)).map((n) => ({ label: !hotNew(base) ? (n ? hotOne(base, n) : 'V0 正式版原样') : hotOne(base, n > hotIn(base) ? n : 0), value: hotNew(base) ? hotVer(base, n) : String(n) }))
export function pinN(base: any, t: any): number {
  const s = String(t || '').trim().replace(/^[vV]/, '')
  if (!hotNew(base)) return /^\d{1,4}$/.test(s) ? +s : -1
  const x = seg(s), b = seg(base)
  return /^\d+\.\d+\.\d+$/.test(s) && x[0] === b[0] && x[1] === b[1] && x[2] >= b[2] ? x[2] - b[2] + hotIn(base) : -1
}
