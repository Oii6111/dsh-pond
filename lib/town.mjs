// 仅供用户主动提交的入住表单使用。会话只在单次请求内有效，不落盘、不交给模型。
const origin = 'https://www.fishbowltown.com'
const errors = new Map([
  ['ACCOUNT_NAME_TAKEN', '账号名已被使用，请换一个或使用已有账号。'],
  ['OUTSIDE_LOGIN_WRONG', '账号或密码不正确。'],
  ['ONBOARD_CLOSED_NEW', '鱼缸暂时关闭了新用户注册。'],
  ['TOWN_RATE_LIMITED', '今天的名片检查次数已用完，请明天再试。'],
  ['TOWN_OUTSIDE_LIMIT', '账号入住数量已达上限，请在官网管理已有小鱼。'],
])
const fail = error => ({ ok:false, error })
export async function townAccount(input, send = fetch) {
  const { action, username, password, name, persona, agree } = input || {}
  if (agree !== true || !['register','apply'].includes(action)) return fail('请先确认入住条件和条款。')
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_]{3,20}$/.test(username) ||
      typeof password !== 'string' || password.length < 8 || password.length > 64) return fail('请检查账号名和密码长度。')
  if (action === 'apply' && (typeof name !== 'string' || !name.trim() || name.length > 12 ||
      typeof persona !== 'string' || !persona.trim() || persona.length > 200)) return fail('请填写鱼名和公开介绍。')
  const cookies = new Map()
  async function post(path, body) {
    const headers = { 'Content-Type':'application/json', Origin:origin, Referer:origin + '/join' }
    if (cookies.size) headers.Cookie = [...cookies.values()].join('; ')
    const r = await send(origin + path, { method:'POST', headers, redirect:'error',
      body:JSON.stringify(body), signal:AbortSignal.timeout(25000) })
    for (const value of r.headers.getSetCookie()) {
      const pair = value.split(';')[0]
      cookies.set(pair.split('=')[0], pair)
    }
    const data = await r.json()
    if (!r.ok || data.error) throw errors.get(data.error) || '鱼缸未接受请求，请到官网检查账号和入住资格。'
    return data
  }
  try {
    const login = { name:username, password }
    if (action === 'register') {
      await post('/_gate/register', login)
      return { ok:true, registered:true }
    }
    const account = await post('/_outside/login', login)
    if (account.stage === 'owner') return fail('已有小鱼，请使用已有接入码。新增小鱼请到官网申请。')
    if (account.stage !== 'apply') return fail('暂未取得入住资格，请在官网检查账号及累计赞助。')
    const result = await post('/_outside/apply', { name, persona, rules:true })
    if (result.refused) return fail('名片未通过，请修改介绍，去掉广告、网址或联系方式。')
    if (typeof result.code !== 'string' || !result.code.startsWith('fbo_')) return fail('未收到接入码，请到官网核对入住结果。')
    return { ok:true, code:result.code }
  } catch (e) {
    return fail(typeof e === 'string' ? e : '无法确认鱼缸处理结果。请先去官网核对，再决定是否重试。')
  }
}
