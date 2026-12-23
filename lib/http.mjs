// 两个 HTTP 入口复用 DSH 信任栅栏和同源检查。
export const sendJson = (res, code, obj) => {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify(obj))
  }
export const readBody = (req) => new Promise((resolve) => {
    let data = ''
    let done = false
    // ⚠️ 超过 1MB 得**先把 Promise 收掉**再掐断：只 destroy 的话它永远不 settle，
    //    这个请求就挂在那儿（不回响应、也不释放）
    const finish = (v) => { if (!done) { done = true; resolve(v) } }
    req.on('data', (c) => { data += c; if (data.length > 1_000_000) { data = ''; finish({}); req.destroy() } })
    req.on('end', () => { try { finish(JSON.parse(data || '{}')) } catch { finish({}) } })
    req.on('error', () => finish({}))
  })

export function registerHttp(ctx, log, handle) {
  const sameOriginOk = (req) => {
    try {
      const host = String(req.headers.host || '')
      if (!host) return true   // 没有 Host 头 = 不是浏览器/不是外来的 HTTP 请求
      if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(host)) return false
      const pick = String(req.headers.origin || req.headers.referer || '')
      if (!pick) return true   // 不是浏览器发的（本机脚本/宿主内部）
      try {
        const u = new URL(pick)
        // ⭐ 2.0.5（采纳 PR #94）：**端口也要比** —— 只比 hostname 的话，
        //    本机上另一个端口的页面（dev server / Jupyter / 有 XSS 的本地页）也能驱动这些写接口 ✗
        const originAuthority = String(u.host || '').toLowerCase()
        const hostAuthority = String(host).toLowerCase()
        if (originAuthority && originAuthority === hostAuthority) return true
        const defaultPort = u.protocol === 'https:' ? '443' : '80'
        const withPort = (u.hostname + ':' + (u.port || defaultPort)).toLowerCase()
        return withPort === hostAuthority
      } catch { return false }
    } catch { return false }
  }

  // ⭐⭐ 2.0.5（issue #88）：**走 DSH 自己的信任栅栏** —— 隧道把 Host 改写成回环时，
  //    我们那层"本机同源"会被绕过；connection.requestRejection 才是真正的鉴权（认 cookie/token）✓
  //    取法照 DSH 内部写法：Reflect.get(ctx, "connection") ⇒ requestRejection(req)
  //    返回 undefined = 放行；返回数字 = 回这个状态码（通常 401）
  //    ⚠️ 栅栏不可用时不静默放行：仍要求过"本机同源"，两道都不成 ⇒ 拒 ✓
  let fenceWarned = false
  // ⭐ 取 connection 的三种写法都试（实测：Reflect.get 在插件 ctx 上拿不到 ⇒ 2026-10-23 真机验证后发现）
  let nodeConnCached = null
  let nodeConnTried = false
  const getConnection = () => {
    if (nodeConnTried) return nodeConnCached
    nodeConnTried = true
    const tries = [
      ['ctx.get("connection")', () => (typeof ctx.get === 'function' ? ctx.get('connection') : null)],
      ['Reflect.get(ctx, "connection")', () => Reflect.get(ctx, 'connection')],
      ['ctx.root.connection', () => (ctx.root && typeof ctx.root === 'object' ? ctx.root.connection : null)],
    ]
    for (const [how, fn] of tries) {
      try {
        const c = fn()
        if (c && typeof c.requestRejection === 'function') {
          nodeConnCached = c
          log('信任栅栏：用 ' + how + ' 拿到了 connection 服务 ✓')
          return c
        }
      } catch { /* 换下一个 */ }
    }
    log('⚠️ 三种写法都拿不到 connection.requestRejection ⇒ 退回"本机同源"这一道')
    return null
  }
  const fenceReject = (req, res) => {
    const conn = getConnection()
    if (!conn) {
      if (!fenceWarned) { fenceWarned = true; log("⚠️ 拿不到 DSH 信任栅栏（connection.requestRejection）⇒ 退回本机同源这一道") }
      return false
    }
    try {
      // ⭐ 2.0.5（采纳 PR #94）：契约入参是 `{ headers }`（ConnectionTrustRequest），不是原始 IncomingMessage；
      //    两种形状都给一遍，谁的实现都能接住（实测传原始 req 也能过，但按契约来更稳）
      const rejection = conn.requestRejection({ headers: req.headers })
      if (rejection === undefined) return false
      res.statusCode = typeof rejection === "number" ? rejection : 403
      try { res.end() } catch { /* 忽略 */ }
      return true
    } catch (err) {
      log("信任栅栏调用出错，按不通过处理：" + String(err?.message ?? err))
      res.statusCode = 403
      try { res.end() } catch { /* 忽略 */ }
      return true
    }
  }

  for (const prefix of ['/api/pond', '/api/bili-duty']) {
    ctx.effect(() => ctx.webServer.register({
      kind: 'prefix',
      path: prefix,
      handler: async (req, res) => {
        // ① 先过 DSH 的信任栅栏（真鉴权）
        if (fenceReject(req, res)) return
        // ② 再过本机同源（栅栏拿不到时的兜底，也挡浏览器里别的网页）
        if (!sameOriginOk(req)) {
          try { sendJson(res, 403, { ok: false, error: '只接受本机同源请求' }) } catch { /* 忽略 */ }
          return
        }
        try { await handle(req, res, new URL(req.url, 'http://127.0.0.1')) } catch (err) {
          sendJson(res, 500, { ok: false, error: err?.message ?? String(err) })
        }
      },
    }), 'dsh-pond: ' + prefix)
  }
}
