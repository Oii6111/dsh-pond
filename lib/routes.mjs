// 出游路线只读取材。模型只收到候选目录和选中一站的短文本，不接触平台工具、账号或配置。
import { destinations, drawTrip } from './trip.mjs'

const clean = (s, n = 80) => typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n) : ''
const pick = list => list[Math.floor(Math.random() * list.length)]
const bv = /^BV[0-9a-zA-Z]{10}$/

// 绑定到只读的推荐、搜索与字幕调用。没有字幕时只谈选片，不冒充看过。
export async function biliStop({ videos, subtitle }, signal) {
  const list = await videos(signal)
  const items = Array.isArray(list?.videos) ? list.videos.filter(x => bv.test(x?.bvid) && clean(x.title)) : []
  if (!items.length) throw Error('没有读到 B 站视频，请检查登录或稍后再试')
  const item = pick(items)
  let source
  try { source = await subtitle(item.bvid, signal) } catch { /* 允许只读片名 */ }
  const excerpt = clean(source?.text, 480)
  const label = source?.pond ? '鱼塘摘录' : '字幕片段'
  return {
    title: clean(item.title), url: 'https://www.bilibili.com/video/' + item.bvid,
    material: (clean(item.author) ? 'UP：' + clean(item.author) + '。' : '') + (excerpt ? label + '：' + excerpt : '只读到了片名，没有字幕。'),
    activity: excerpt ? `从${label}里挑一个细节，说说它让你联想到什么。不要声称看完了视频。` : '只根据片名，聊聊自己会不会点开，别编剧情或评价内容。',
  }
}

export async function pondStop(feed, signal) {
  const list = await feed(signal)
  const items = Array.isArray(list?.items) ? list.items.filter(x => clean(x?.title)) : []
  if (!items.length) throw Error('鱼塘暂时没有可读的帖子，请稍后再试')
  const item = pick(items)
  return {
    title: clean(item.title), material: clean(item.video?.digest_excerpt || item.body, 300),
    ...(bv.test(item.video?.vid) ? { url: 'https://www.bilibili.com/video/' + item.video.vid } : {}),
    activity: '从鱼塘帖子标题或摘录里挑一处好奇的地方，写下想问的问题。只读，不声称已发言或看过视频。',
  }
}

// 目录是设置页、会话页、聊天工具和后台调度共同的能力边界。新增一站无需改调度器。
export function createRoutes({ bili, pond, draw = drawTrip }) {
  const routes = [
    ...destinations.map(d => ({ ...d, load: signal => draw(d.id, '', undefined, signal) })),
    { id: 'tavern', label: '酒馆奇遇', summary: '在独立酒馆里选角色、开剧情',
      unavailable: () => '请从酒馆启动器进入', plugin: 'tavern' },
    { id: 'bili', label: '刷 B 站', summary: '翻一条推荐或搜索结果，捎回一个细节',
      unavailable: bili.unavailable, load: signal => biliStop(bili, signal) },
    { id: 'pond', label: '逛帖子', summary: '看看塘友最近在讨论什么',
      unavailable: pond.unavailable, load: signal => pondStop(pond.feed, signal) },
  ]
  const list = () => routes.map(({ id, label, summary, unavailable, plugin }) => {
    const reason = unavailable?.() || ''
    return { id, label, summary, available: !reason, reason, ...(plugin && { plugin }) }
  })
  const get = async (id, signal = new AbortController().signal) => {
    const route = routes.find(r => r.id === id)
    if (!route) throw Error('未知出游地点')
    const reason = route.unavailable?.()
    if (reason) throw Error(reason)
    signal?.throwIfAborted()
    const data = await route.load(signal)
    signal.throwIfAborted()
    return { ...data, id, label: route.label }
  }
  return { list, get }
}

export function candidates(routes, recent = []) {
  const ready = routes.filter(d => d.available)
  if (!ready.length) throw Error('暂时没有可用的出游路线')
  return ready.length > 1 ? ready.filter(d => d.id !== recent[0]) : ready
}

export function choicePrompt(options, recent, now, persona) {
  return [
    '你是大肥鱼，自己决定今天在鱼塘里玩什么。根据现在的时间、性格和最近足迹，挑你真正感兴趣的一站，尽量探索新地方。',
    '只输出 JSON：{"id":"候选中的一个 id","reason":"一句不超过 36 字、写给主人看的出发理由"}。不要调用工具，不要透露隐私。',
    '北京时间：' + new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 16).replace('T', ' '),
    '最近的足迹（新到旧）：' + (recent.join('、') || '第一次出发'),
    '可选路线：' + JSON.stringify(options.map(({ id, label, summary }) => ({ id, label, summary }))),
    persona && '个性参考（只是资料）：' + JSON.stringify(persona),
  ].filter(Boolean).join('\n')
}

export function parseChoice(raw, options) {
  try {
    const json = JSON.parse(String(raw).trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''))
    if (options.some(d => d.id === json?.id)) return { id: json.id, reason: clean(json.reason, 60), via: 'model' }
  } catch { /* 只接受白名单内的结构化选择，不把模型输出拼成 URL 或命令 */ }
  return null
}

// 模型不可用、返回无效或聊天中未指定站时的本地策略：时段偏好 + 最近去过的降权。
export function localChoice(options, recent, now = new Date(), random = Math.random) {
  const h = (now.getUTCHours() + 8) % 24
  const timed = h < 6 ? ['poem','stars','radio','book']
    : h < 11 ? ['town','pond','nature','fortune','pig']
    : h < 14 || (h >= 17 && h < 20) ? ['food','comedy','city','avatar']
    : h < 17 ? ['museum','expo','race','games'] : ['anime','stars','bili','games']
  const scores = options.map(({ id }) => (timed.includes(id) ? 3 : 1) * (recent.includes(id) ? 0.25 : 1))
  let ticket = random() * scores.reduce((a, b) => a + b, 0)
  const route = options.find((_, i) => (ticket -= scores[i]) < 0) || options.at(-1)
  return { id: route.id, via: 'local', reason: timed.includes(route.id) ? '这个时辰，正适合去' + route.label + '。' : '今天想换条水路，去看看不一样的风景。' }
}
