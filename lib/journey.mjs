import { join } from 'node:path'
import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dayKey, readJson, writeJson } from './state.mjs'
import { outings } from './outings/catalog.mjs'
import { games } from './arcade.mjs'
import { classicStops, tripPrompt } from './trip.mjs'
import { candidates, choicePrompt, localChoice, parseChoice } from './routes.mjs'
import { dayProgress, nextMoment, dayCardPrompt, momentText } from './day-trip.mjs'

const HISTORY_LIMIT = 12
const routeId = c => Object.hasOwn(games,c.id) ? 'games' : c.id
const presents = {
  ...Object.fromEntries(Object.entries(outings).map(([id,o])=>[id,[o.gift,o.note]])),
  ...Object.fromEntries(Object.entries(games).map(([id,game])=>[id, game.slice(2)])),
  town: ['纸风车', '镇口的风把报纸翻了一页。'], food: ['橘子小灯', '闻到香味了，想给你留一口。'],
  anime: ['纸星星', '坐在最后一排，刚好看见一颗星星。'], poem: ['芦叶书签', '有一句话，想等回家再念给你听。'],
  bili: ['小纸船', '刚发现个好玩的，回去再讲。'],
  pond: ['一封回家信', '在水边坐了一会儿，忽然想起你。'],
}

// 按宿主当地时间归家。逐段保存经历，等待期间不占用会话或运行锁。
function planDay(now, pack) {
  const due = new Date(now)
  due.setHours(18, 0, 0, 0)
  if (now >= due) throw Error('今天已过归家时间，可以马上逛一圈。')
  if (!['饭团', '小相机', '玻璃瓶', ''].includes(pack)) throw Error('未知行囊物品')
  return { id:randomUUID(), pack, startedAt:now.toISOString(), returnAt:due.toISOString(), steps:[] }
}
const validCard = c => c && typeof c.id === 'string' && typeof c.text === 'string' && typeof c.at === 'string'
function put(path, value) {
  writeJson(path + '.tmp', value)
  renameSync(path + '.tmp', path)
}

// 旧版单卡仍可读。只存本地、限制张数；不把取材原文、账号配置或模型的选择提示写入足迹。
function album(dir) {
  const file = join(dir, 'postcards.json')
  const latest = join(dir, 'postcard.json')
  const read = () => {
    const saved = readJson(file, [])
    const cards = Array.isArray(saved) ? saved.filter(validCard).slice(0, HISTORY_LIMIT + 1) : []
    const old = readJson(latest, null)
    if (validCard(old) && (!cards.length || old.at > cards[0].at)) cards.unshift(old)
    return cards
  }
  const add = card => {
    // 额外一格留给未到家的卡，白天仍能翻到之前的 12 张。
    const history = [card, ...read()].slice(0, HISTORY_LIMIT)
    put(file, history)
    put(latest, card)
  }
  function recall(now, due) {
    const history = read()
    const card = history[0]
    if (!card?.returnAt || card.returnAt !== due || Date.parse(due) <= now.getTime()) return false
    card.at = card.returnAt = now.toISOString()
    put(latest, card)
    put(file, history.slice(0, HISTORY_LIMIT))
    return true
  }
  return { read, add, recall }
}

// HTTP 和排班只负责发起；选站、取材、写卡和释放锁归同一个生命周期。
export function createJourney({ dir, routes, lock, model, persona, log, clock = () => new Date() }) {
  const cards = album(dir)
  const dayFile = join(dir, 'day-trip.json')
  let current = null
  let error = ''
  let chatLast = ''
  let disposed = false
  const arrived = (c, now) => !c.returnAt || !(Date.parse(c.returnAt) > now.getTime())
  const recent = (now = clock()) => cards.read().filter(c => arrived(c, now)).slice(0, 5).map(routeId)
  function pendingDay(all = cards.read()) {
    const day = readJson(dayFile, null)
    if (!/^[0-9a-f-]{36}$/.test(day?.id || '') || !Array.isArray(day.steps) || all.some(card => card.dayId === day.id)) return null
    return day
  }
  const recallFile = day => join(dir, 'recall-' + day.id + '.json')
  const recallAt = day => readJson(recallFile(day), null)?.at
  const status = () => {
    const now = clock()
    const all = cards.read()
    const history = all.filter(c => arrived(c, now)).slice(0, HISTORY_LIMIT)
    const away = all.find(c => !arrived(c, now))
    const day = pendingDay(all)
    const today = history.find(c => c.returnAt && dayKey(new Date(c.returnAt)) === dayKey(now))
    const note = day ? day.steps.at(-1)?.hint || ''
      : away && now.getHours() >= 12 ? (away.note || presents[away.id]?.[1]) : ''
    let journey
    if (day) {
      const returning = recallAt(day) || now >= new Date(day.returnAt)
      const progress = dayProgress(day, now)
      journey = { outingId:day.id, phase:returning ? 'returning' : day.steps.length ? 'away' : 'packing',
        step:current?.info.phase, returnAt:day.returnAt, pack:day.pack, note,
        completed:day.steps.length, total:progress.total, nextAt:!returning ? progress.nextAt : '' }
    } else if (away) journey = { phase:'away', returnAt:away.returnAt, pack:away.pack, note }
    else journey = current ? { ...current.info } : null
    return {
      destinations: routes.list(), traveling: Boolean(current || day || away), tripError: error,
      canDayTrip: !current && !day && !away && !today && now.getHours() < 18,
      returnedAt: today?.returnAt || '',
      journey,
      postcard: history[0] || null, postcards: history,
    }
  }
  function prepare(to, last, classic = false) {
    const list = routes.list().filter(d => !classic || classicStops.includes(d.id))
    if (to === 'auto' || to === 'random') {
      const options = candidates(to === 'random' ? list.filter(d => !['bili', 'pond'].includes(d.id)) : list, last)
      const choice = to === 'random' ? { id: options[Math.floor(Math.random() * options.length)].id, via: 'random', reason: '' } : null
      return { options, choice }
    }
    const route = list.find(d => d.id === to)
    if (!route) throw Error('未知出游地点')
    if (!route.available) throw Error(route.reason)
    return { options: [route], choice: { id: to, via: 'manual', reason: '' } }
  }
  // 聊天和后台行程都只给自主行程改道，用户指定的目的地不可擅自替换。
  async function visit(plan, choice, signal, onVisit = () => {}) {
    const load = async selected => {
      signal?.throwIfAborted()
      const option = plan.options.find(d => d.id === selected.id)
      onVisit({ ...selected, label: option.label, phase: 'visiting' })
      return { trip: await routes.get(selected.id, signal), choice: selected }
    }
    try { return await load(choice) } catch (e) {
      signal?.throwIfAborted()
      const backup = plan.options.find(d => d.id !== choice.id && ['poem', 'stars'].includes(d.id))
      if (choice.via === 'manual' || !backup) throw e
      const from = plan.options.find(d => d.id === choice.id)
      return load({ id: backup.id, via: 'detour', reason: from.label + '暂时去不了，换个地方逛逛。' })
    }
  }

  // 当前聊天的模型可自己指定一站；没有指定时按时段与足迹选择，不启动嵌套会话。
  async function chat(to = 'auto', signal) {
    const last = [chatLast, ...recent()].filter(Boolean)
    const plan = prepare(to, last)
    const { trip, choice } = await visit(plan, plan.choice || localChoice(plan.options, last), signal)
    chatLast = trip.id
    return { ...trip, reason: choice.reason, via: choice.via }
  }

  async function select(plan, last, signal, voice, nextIdea = '', allowLocal = false) {
    let choice = plan.choice
    if (!choice) {
      const now = clock()
      try {
        const prompt = choicePrompt(plan.options, last, now, voice)
        const idea = plan.options.find(d => d.id === nextIdea)
        const raw = await model(prompt + (idea ? '\n上趟留下的心愿：还想去' + idea.label + '。' : ''), { signal, timeout: 35_000 })
        choice = parseChoice(raw, plan.options)
      } catch (e) {
        signal.throwIfAborted()
        if (e?.stopJourney && !allowLocal) throw e
      }
      if (!choice) {
        log('自主选站没有得到可用选择，改按时段和足迹选站')
        choice = localChoice(plan.options, last, now)
      }
    }
    return choice
  }

  async function travel(run, plan, last) {
    const { info, controller: { signal } } = run
    const voice = persona()
    const choice = await select(plan, last, signal, voice)
    const { trip, choice: selected } = await visit(plan, choice, signal, progress => {
      Object.assign(info, progress)
      log(`出游（${info.why}）：${info.label} · ${info.via}`)
    })
    signal.throwIfAborted()
    info.phase = 'writing'
    const raw = await model(tripPrompt(trip, voice), { signal, timeout: 120_000 })
    signal.throwIfAborted()
    const text = String(raw || '').trim().slice(0, 1000)
    if (!text) throw Error('模型没有返回正文，请在鱼塘里测试写卡。')
    const { id, label, title, url, local } = trip
    try {
      cards.add({ id, label, title, url, local: Boolean(local), text, at:clock().toISOString(),
        via: selected.via, reason: selected.reason })
    } catch { throw Error('明信片保存失败，请检查插件家目录写入权限') }
    chatLast = ''
  }

  async function playMoment(day, run) {
    const { info, controller: { signal } } = run
    const used = day.steps.filter(step => step.kind === 'stop').map(step => step.id)
    const ready = routes.list().filter(d => d.available)
    const moment = nextMoment(day, ready.map(d => d.id))
    if (!moment.target || moment.kind === 'event') return moment
    try {
      const last = recent()
      const plan = moment.target === 'auto' ? prepare('auto', last)
        : { options:ready.filter(d => !used.includes(d.id)), choice:{ id:moment.target, via:'local', reason:'' } }
      const choice = await select(plan, last, signal, persona(), day.nextIdea, true)
      const { trip, choice: selected } = await visit(plan, choice, signal, progress => Object.assign(info, progress))
      const [gift, hint] = presents[trip.game || trip.id] || []
      return { kind:'stop', id:trip.id, label:trip.label, title:trip.title, url:trip.url,
        material:trip.material?.slice(0, 420), activity:trip.activity, local:Boolean(trip.local),
        via:selected.via, reason:selected.reason, gift, hint, thread:trip.id === moment.target ? moment.thread : undefined }
    } catch (e) {
      signal.throwIfAborted()
      log('一日游这一站未完成：' + e.message)
      return { kind:'event', text:'想去的地方暂时进不去，我就在塘边待了一会儿。', hint:'她在塘边歇了一会儿。' }
    }
  }

  async function finishDay(day, run) {
    const { info, controller: { signal } } = run
    info.phase = 'writing'
    const request = recallAt(day)
    const returnAt = request || day.returnAt
    const steps = day.steps.filter(step => !request || step.at <= request)
    const first = steps.find(step => step.kind === 'stop')
    const last = steps.findLast(step => step.kind === 'stop')
    const gift = last?.gift
    let text = ''
    if (steps.length) {
      try {
        const raw = await model(dayCardPrompt({ ...day, steps, recallAt:request }, persona(), gift), { signal, timeout:45_000 })
        text = String(raw || '').trim().slice(0, 1000)
      } catch (e) {
        signal.throwIfAborted()
        log('归家写卡失败，使用已经记下的足迹：' + e.message)
      }
    }
    signal.throwIfAborted()
    const moments = steps.map(step => ({ at:step.at, text:momentText(step), kind:step.kind }))
    const lead = steps.findLast(step => step.kind === 'event' && (step.nextIdea || step.thread && step.target))
    const nextIdea = lead?.nextIdea || (lead?.target && !steps.some(step => step.kind === 'stop' && step.thread === lead.thread) ? lead.target : '')
    const card = { dayId:day.id, id:first?.id || 'day', label:first?.label || '塘边出游',
      title:first?.title || '今天的鱼塘', url:first?.url, local:Boolean(first?.local), via:first?.via, reason:first?.reason,
      at:clock().toISOString(), returnAt, pack:day.pack, gift, moments, nextIdea,
      firstThread:steps.find(step => step.kind === 'event' && step.thread)?.thread,
      text:text || (moments.length ? '我回来啦！今天的事都记在下面了。' : '才出门就听见你喊我啦，改天再一起去塘里看看。') }
    cards.add(card)
    chatLast = ''
    for (const file of [dayFile, recallFile(day)]) {
      try { rmSync(file, { force:true }) } catch (e) { log('归家后清理行程记录失败：' + e.message) }
    }
  }

  async function runDay(day, run) {
    const { signal } = run.controller
    while (true) {
      signal.throwIfAborted()
      if (recallAt(day)) return finishDay(day, run)
      const progress = dayProgress(day, clock())
      if (!progress.canPlay) {
        if (progress.canReturn) await finishDay(day, run)
        return
      }
      run.info.phase = 'visiting'
      const moment = await playMoment(day, run)
      signal.throwIfAborted()
      if (recallAt(day)) continue
      day.steps.push({ ...moment, at:clock().toISOString() })
      put(dayFile, day)
    }
  }

  // 锁只在实际推进或写卡时持有。重启后从本地记录恢复，到点最多补跑七段。
  function begin(why, work, dayId) {
    const run = { controller:new AbortController(), dayId, info:{ why, phase:'choosing', startedAt:clock().toISOString() } }
    current = run
    error = ''
    run.done = work(run).catch(e => {
      if (run.controller.signal.aborted) return
      error = e?.message || '出游未完成，请稍后再试'
      log('出游失败：' + error)
    }).finally(() => {
      current = null
      lock.release()
    }).then(() => {
      if (dayId && run.controller.signal.aborted && !disposed) return tick()
    })
    return run
  }

  function tick() {
    if (disposed || lock.busy) return current?.done
    const pending = pendingDay()
    if (!pending) return
    const progress = dayProgress(pending, clock())
    if (!recallAt(pending) && !progress.canPlay && !progress.canReturn) return
    if (!lock.acquire('day-trip')) return
    const day = pendingDay()
    if (day?.id !== pending.id) {
      lock.release()
      return
    }
    return begin('day-trip', run => runDay(day, run), day.id).done
  }

  function start(why, to = 'auto', outing = null) {
    if (disposed) return { started: false, error: '插件已卸载' }
    if (lock.busy) return { started: false, busy: true, error: '大肥鱼还没回来，请稍后再试' }
    if (!lock.acquire(why)) return { started: false, busy: true, error: '另一个宿主正在出游' }
    const now = clock()
    let plan, day, last
    try {
      const all = cards.read()
      if (pendingDay(all) || all.some(c => !arrived(c, now))) {
        lock.release()
        return { started:false, busy:true, error:'大肥鱼已出门，可以在鱼塘首页叫它回来。' }
      }
      if (outing) {
        if (to !== 'auto') throw Error('一日游由大肥鱼自己选站')
        if (all.some(c => c.returnAt && dayKey(new Date(c.returnAt)) === dayKey(now))) throw Error('今天已经完成过一日游。')
        day = planDay(now, outing.pack ?? '饭团')
        const latest = all.find(c => c.dayId)
        day.nextIdea = latest?.nextIdea || ''
        day.previousThread = latest?.firstThread || ''
        put(dayFile, day)
      } else {
        last = all.slice(0, 5).map(routeId)
        plan = prepare(to, last, to === 'random' && why.startsWith('window:'))
      }
    } catch (e) {
      lock.release()
      return { started: false, error: e.message }
    }
    if (day) {
      begin(why, run => runDay(day, run), day.id)
      return { started:true, journey:status().journey }
    }
    const run = begin(why, task => travel(task, plan, last))
    return { started: true, journey: { ...run.info }, label: run.info.label || '' }
  }
  function recall(due, id) {
    const day = pendingDay()
    if (day) {
      const now = clock()
      if (day.returnAt !== due || id && id !== day.id || now >= new Date(due)) {
        return { ok:false, error:'这趟出游已经结束，请刷新查看。' }
      }
      // 单独记录召回请求，让另一个宿主持有行程锁时也能收到。已发出的请求保留原时间。
      try { writeFileSync(recallFile(day), JSON.stringify({ at:now.toISOString() }), {flag:'wx'}) }
      catch (e) {
        if (e.code !== 'EEXIST') return { ok:false, error:'没能叫回大肥鱼，请重试。' }
      }
      if (current?.dayId === day.id && current.info.phase !== 'writing') current.controller.abort()
      else tick()
      return { ok:true, ...status() }
    }
    if (!lock.acquire('recall')) return { ok:false, error:'正在准备行程，请稍后再试。' }
    try {
      if (!cards.recall(clock(), due)) return { ok:false, error:'这趟出游已经结束，请刷新查看。' }
      error = ''
      return { ok:true, ...status() }
    } catch { return { ok:false, error:'归家记录保存失败，请重试。' } }
    finally { lock.release() }
  }
  function dispose() {
    disposed = true
    current?.controller.abort()
  }
  return { status, chat, start, tick, recall, dispose, clearError() { error = '' } }
}
