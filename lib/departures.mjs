import { join } from 'node:path'
import { rmSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dayKey, inWindow, readJson, writeJson, WINDOWS } from './state.mjs'

export const DEFAULT_PLAN = 'auto'
export function normalizePlan(raw) {
  const parts = String(raw || '').toLowerCase().split(/[,，\s]+/)
    .filter(part => ['auto', 'trip', 'bili', 'pond'].includes(part)).slice(0, 4)
  return parts.join(',') || DEFAULT_PLAN
}

// 运行锁对所有出游和旧版专程生效。独占创建，兼容旧宿主留下的 pid/ts 锁与释放标记。
export function createLock(dir, log) {
  const file = join(dir, 'run-lock.json')
  const owner = randomUUID()
  let busy = false
  function acquire(why) {
    if (busy) return false
    const claim = () => writeFileSync(file, JSON.stringify({ owner, why, pid: process.pid, ts: Date.now() }), { flag: 'wx' })
    try {
      try { claim() } catch (e) {
        if (e.code !== 'EEXIST') throw e
        const old = readJson(file, null)
        if (!old && Date.now() - statSync(file).mtimeMs < 10_000) return false
        if (old?.pid && Date.now() - old.ts < 10 * 60_000) {
          try { process.kill(Number(old.pid), 0); return false } catch (err) { if (err.code !== 'ESRCH') return false }
        }
        rmSync(file)
        claim()
      }
      busy = true
      return true
    } catch (e) {
      if (e.code !== 'EEXIST') log('无法取得出游锁：' + e.message)
      return false
    }
  }
  function release() {
    if (!busy) return
    busy = false
    try { if (readJson(file, null)?.owner === owner) rmSync(file) } catch (e) { log('释放出游锁失败：' + e.message) }
  }
  return { acquire, release, get busy() { return busy } }
}

// auto / trip 为只读明信片，bili / pond 保留老用户明确选用的日报或社交专程。
// 窗口只负责分发；是否有资格、如何执行由具体路线决定。
export function installSchedule({ ctx, dir, cfg, refreshCfg, lock, plans, log }) {
  const file = join(dir, 'state.json')
  const tick = () => {
    try {
      refreshCfg()
      if (!cfg.peakValley || lock.busy) return
      const now = new Date()
      const day = dayKey(now)
      const saved = readJson(file, {})
      const state = saved?.day === day ? saved : { day, count: 0, picked: 0, windows: {} }
      const plan = normalizePlan(cfg.roundPlan).split(',')
      const enabled = Object.keys(WINDOWS).filter(k => cfg[k])
      for (const [i, k] of enabled.entries()) {
        const key = `${day}:${k}`
        if (!inWindow(now, WINDOWS[k]) || state.windows?.[key]) continue
        const kind = plan[i] ?? plan.at(-1)
        const route = plans[kind]
        if (!route || (route.ready && !route.ready(now))) continue
        const result = route.start(`window:${k}:${kind}`)
        if (result.busy) return // 下次再试，不能把被手动出游占用的窗口消耗掉
        state.windows = { ...state.windows, [key]: true }
        if (result.started) {
          if (route.countRound) state.count = Number(state.count || 0) + 1
          state.lastRunAt = now.toISOString()
          state.lastWhy = `${k}:${kind}`
          state.lastKind = kind
        } else log('本窗口未出发：' + result.error)
        writeJson(file, state)
        return
      }
    } catch (e) { log('检查出游时段失败：' + e.message) }
  }
  const timer = setInterval(tick, 60_000)
  timer.unref?.()
  ctx.effect(() => () => clearInterval(timer), 'dsh-pond: 出游时段')
}
