import { join } from 'node:path'
import { renameSync } from 'node:fs'
import { dayKey, readJson, writeJson } from './state.mjs'
import { tripPrompt } from './trip.mjs'
import { candidates, choicePrompt, localChoice, parseChoice } from './routes.mjs'

const HISTORY_LIMIT = 12
const presents = {
  town: ['纸风车', '镇口的风把报纸翻了一页。'], food: ['橘子小灯', '闻到香味了，想给你留一口。'],
  anime: ['纸星星', '坐在最后一排，刚好看见一颗星星。'], poem: ['芦叶书签', '有一句话，想等回家再念给你听。'],
  tavern: ['双人船票', '船靠岸了。下回想带你一起来。'], bili: ['小纸船', '刚发现个好玩的，回去再讲。'],
  pond: ['一封回家信', '在水边坐了一会儿，忽然想起你。'],
}

// 按宿主当地时间归家。只封存写好的卡，等待期间不占用会话或运行锁。
function planDay(now, pack) {
  const due = new Date(now)
  due.setHours(18, 0, 0, 0)
  if (now >= due) throw Error('今天已过归家时间，可以马上逛一圈。')
  if (!['饭团', '小相机', '玻璃瓶', ''].includes(pack)) throw Error('未知行囊物品')
  return { pack, returnAt: due.toISOString() }
}
const validCard = c => c && typeof c.id === 'string' && typeof c.text === 'string' && typeof c.at === 'string'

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
  const put = (path, value) => {
    writeJson(path + '.tmp', value)
    renameSync(path + '.tmp', path)
  }
  const add = card => {
    // 额外一格留给未到家的卡，白天仍能翻到之前的 12 张。
    const history = [card, ...read()].slice(0, HISTORY_LIMIT + Number(Boolean(card.returnAt)))
    put(file, history)
    put(latest, card)
  }
  return { read, add }
}

// HTTP 和排班只负责发起；选站、取材、写卡和释放锁归同一个生命周期。
export function createJourney({ dir, routes, lock, model, persona, log, clock = () => new Date() }) {
  const cards = album(dir)
  let current = null
  let error = ''
  let chatLast = ''
  let disposed = false
  const arrived = (c, now) => !c.returnAt || !(Date.parse(c.returnAt) > now.getTime())
  const recent = (now = clock()) => cards.read().filter(c => arrived(c, now)).slice(0, 5).map(c => c.id)
  const status = () => {
    const now = clock()
    const all = cards.read()
    const history = all.filter(c => arrived(c, now)).slice(0, HISTORY_LIMIT)
    const away = all.find(c => !arrived(c, now))
    const day = current?.day || away
    const today = history.find(c => c.returnAt && dayKey(new Date(c.returnAt)) === dayKey(now))
    const note = away && now.getHours() >= 12 ? presents[away.id]?.[1] : ''
    return {
      destinations: routes.list(), traveling: Boolean(current || away), tripError: error,
      canDayTrip: !day && !today && now.getHours() < 18,
      returnedAt: today?.returnAt || '',
      journey: day ? { phase: current ? 'packing' : 'away', returnAt: day.returnAt, pack: day.pack, note }
        : current ? { ...current.info } : null,
      postcard: history[0] || null, postcards: history,
    }
  }
  function prepare(to, last) {
    const list = routes.list()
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
      const backup = plan.options.find(d => d.id !== choice.id && ['poem', 'tavern'].includes(d.id))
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

  async function travel(run, plan, last) {
    const { info, controller, day } = run
    const { signal } = controller
    const voice = persona()
    let choice = plan.choice
    if (!choice) {
        const now = clock()
      try {
        const raw = await model(choicePrompt(plan.options, last, now, voice), { signal, timeout: 35_000 })
        choice = parseChoice(raw, plan.options)
      } catch { signal.throwIfAborted() }
      if (!choice) {
        log('自主选站没有得到可用选择，改按时段和足迹选站')
        choice = localChoice(plan.options, last, now)
      }
    }
    const { trip, choice: selected } = await visit(plan, choice, signal, progress => {
      Object.assign(info, progress)
      log(`出游（${info.why}）：${info.label} · ${info.via}`)
    })
    signal.throwIfAborted()
    info.phase = 'writing'
    const gift = day && presents[trip.id][0]
    const raw = await model(tripPrompt(trip, voice, day && { pack: day.pack, gift }), { signal, timeout: 120_000 })
    signal.throwIfAborted()
    const text = String(raw || '').trim().slice(0, 1000)
    if (!text) throw Error('没收到明信片，请检查 DSH 登录和模型设置')
    const { id, label, title, url, local } = trip
    try {
      cards.add({ id, label, title, url, local: Boolean(local), text, at: day?.returnAt || clock().toISOString(),
        via: selected.via, reason: selected.reason, ...(day && { ...day, gift, note: presents[id][1] }) })
    } catch { throw Error('明信片保存失败，请检查插件家目录写入权限') }
    chatLast = ''
  }

  function start(why, to = 'auto', outing = null) {
    if (disposed) return { started: false, error: '插件已卸载' }
    if (lock.busy) return { started: false, busy: true, error: '大肥鱼还没回来，请稍后再试' }
    if (!lock.acquire(why)) return { started: false, busy: true, error: '另一个宿主正在出游' }
    const now = clock()
    let plan, day, last
    try {
      const all = cards.read()
      if (all.some(c => !arrived(c, now))) throw Error('大肥鱼已出门，傍晚六点回来。')
      if (outing) {
        if (to !== 'auto') throw Error('一日游由大肥鱼自己选站')
        day = planDay(now, outing.pack ?? '饭团')
      }
      last = all.slice(0, 5).map(c => c.id)
      plan = prepare(to, last)
    } catch (e) {
      lock.release()
      return { started: false, error: e.message }
    }
    const run = { controller: new AbortController(), day, info: { why, phase: 'choosing', startedAt: now.toISOString() } }
    current = run
    error = ''
    travel(run, plan, last).catch(e => {
      error = e?.message || '出游未完成，请稍后再试'
      log('出游失败：' + error)
    }).finally(() => {
      if (current === run) { current = null; lock.release() }
    })
    if (day) return { started: true, journey: { ...day, phase: 'packing' } }
    return { started: true, journey: { ...run.info }, label: run.info.label || '' }
  }
  function dispose() {
    disposed = true
    current?.controller.abort()
  }
  return { status, chat, start, dispose }
}
