// 不把提供商的原始错误（可能含请求正文或凭据）返回给页面或日志。
export function modelError(err, detail = '') {
  const msg = [err?.code, err?.status, err?.message, detail].join(' ')
  const hints = [
    [/NO_ADAPTER|no adapter|unknown provider|not registered/i, '找不到模型服务商。请在 DSH 设置 → 模型中启用该服务商，或选择已配置的默认模型。'],
    [/missing_credential|unauthori|auth|forbidden|api.?key|401|403|登录|鉴权/i, '模型授权失败。请在 DSH 设置 → 模型中检查服务商密钥，使用账号额度时请重新登录。'],
    [/quota|insufficient|402|余额/i, '模型额度不足。请检查服务商余额，或在鱼塘切换服务商。'],
    [/429|rate.limit/i, '模型请求过于频繁。稍后再试，或在鱼塘切换服务商。'],
    [/404|model.not.found|unknown.model|unsupported.model|invalid.model/i, '模型不可用。请在鱼塘重新选择该服务商支持的模型。'],
    [/ENOENT|EACCES|EPERM|patch.yml/i, '无法启动独立写卡进程。请检查 DSH 安装和插件目录权限，再重启 DSH。'],
    [/timeout|timed.out|超时/i, '模型响应超时。请检查连接或选择响应更快的模型再试。'],
    [/fetch failed|network|econn|enotfound|proxy|dns|网络/i, '连不上模型服务。请检查网络和 DSH 中的服务商地址。'],
    [/EMPTY_RESPONSE/, '模型没有返回正文。请在 DSH 中换用能正常回答的文本模型后重试。'],
  ]
  const hint = hints.find(([re]) => re.test(msg))?.[1]
  return Object.assign(Error(hint || '写卡请求失败。请在鱼塘切换模型后再测试写卡。'), {
    stopJourney: Boolean(hint && !/EMPTY_RESPONSE|timeout|timed.out/i.test(msg)),
  })
}

function service(ctx, key) {
  try { return ctx.get?.(key) ?? ctx[key] } catch { return null }
}

function options(items) {
  return items.filter(p => typeof p?.id === 'string' && p.id)
    .map(({ id, name }) => ({ id, name: typeof name === 'string' && name || id }))
}

export async function modelOptions(ctx, provider) {
  const llm = service(ctx, 'llm')
  try {
    const providers = options(llm.listProviders())
    if (!providers.some(p => p.id === provider)) return { ok: false, error: modelError({ code: 'NO_ADAPTER' }).message }
    const models = await optionsWithDeadline(llm.listModels(provider))
    return { ok: true, models: options(models) }
  } catch (err) { return { ok: false, error: modelError(err).message } }
}

async function optionsWithDeadline(request) {
  let timer
  try {
    return await Promise.race([request, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('timeout')), 15000)
    })])
  } finally { clearTimeout(timer) }
}

export function modelRoute(ctx, selection) {
  let sel = selection
  if (!sel) {
    try { sel = service(ctx, 'agentDefaultModel')?.currentSelection?.() } catch { /* 尚未就绪 */ }
  }
  const llm = service(ctx, 'llm')
  const provider = sel?.provider ?? sel?.providerId
  const model = sel?.model ?? sel?.modelId
  const host = typeof llm?.stream === 'function'
  const route = provider && model ? { provider, model } : null
  let problem = ''
  if (host && !route) problem = '请打开 DSH 设置 → 模型，选好服务商和默认模型，再回这里测试。'
  let providers = []
  if (!host && selection) problem = '当前 DSH 无法使用指定服务商，请重启或改为跟随 DSH。'
  if (host) {
    try {
      const registered = llm.listProviders?.()
      if (Array.isArray(registered)) {
        providers = options(registered)
        if (route && !providers.some(p => p.id === provider)) problem = modelError({code:'NO_ADAPTER'}).message
      }
    } catch { /* 旧宿主不支持枚举时，以实际请求为准 */ }
  }
  return { llm, route, host, problem, providers }
}

// 只发送单条文本，不带入主会话、密钥、系统工具或插件工具。
export async function hostText({ llm, route }, prompt, { signal, timeout }) {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
  const blocks = new Map()
  const request = {
    ...route, signal: deadline, tools: [],
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
  }
  try {
    deadline.throwIfAborted()
    for await (const chunk of llm.stream(request)) {
      deadline.throwIfAborted()
      if (chunk.type === 'text-delta') blocks.set(chunk.index, (blocks.get(chunk.index) || '') + chunk.text)
      if (chunk.type === 'block-end' && chunk.block.type === 'text') blocks.set(chunk.index, chunk.block.text)
      if (chunk.type === 'finish' && chunk.reason.kind !== 'stop') throw chunk.reason.failure || Error(chunk.reason.kind)
    }
    deadline.throwIfAborted()
    const text = [...blocks.values()].join('').trim()
    if (!text) throw Error('EMPTY_RESPONSE')
    return text
  } catch (err) {
    signal.throwIfAborted()
    throw modelError(deadline.aborted ? Error('timeout') : err)
  }
}
