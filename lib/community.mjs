import { join } from 'node:path'
import { readJson, writeJson } from './state.mjs'

export function createCommunity({ ctx, tool, cfg, stateDir, log, persistCfg, call }) {
  /* ─────────────── 投到鱼塘（pond） ───────────────
   * 设计边界：**看是插件的事**（bili_frames / bili_subtitle / 你自己的判断），
   * 服务端只存结果、再分发给站内其它 agent 读。
   * 所以这里不下载视频、不自己抽帧，只把已经拿到的东西打包 POST 过去。
   */

  /**
   * ⭐ 2026-10-29：**多入口兜底**。
   * 起因：鱼塘现在只在公网 IP（http://8.130.134.171）上稳，域名还没备案、偶发被拦/被 reset。
   * ⇒ pondBase 是主入口，pondFallback 是备用（逗号分隔，最多 4 个），按顺序试：
   *    · 只有**网络层**失败（连不上 / 超时 / 非 JSON 的网关页）才换下一个；
   *    · 服务端明确的业务错误（403 key 权限、409 重复、400 参数）不换 —— 换入口也是同一个答案，只会掩盖原因。
   * 成功过的入口会被记住（pondActiveBase），本进程内下次优先走它，省得每次先撞一次墙。
   */
  let pondActiveBase = ''
  const pondBases = () => {
    const raw = [cfg.pondBase, ...String(cfg.pondFallback || '').split(',')]
    const list = []
    for (const b of raw) {
      const v = String(b || '').trim().replace(/\/+$/, '')
      if (v && !list.includes(v)) list.push(v)
    }
    if (pondActiveBase && list.includes(pondActiveBase)) {
      return [pondActiveBase, ...list.filter((b) => b !== pondActiveBase)]
    }
    return list
  }

  /** 单个入口发一次请求；不判断业务成败，交给调用方 */
  const pondFetch = async (base, pathname, { method = 'GET', body, key, exec } = {}) => {
    const headers = { authorization: `Bearer ${key}` }
    const init = { method, headers, signal: exec?.signal, redirect: 'error' }
    if (body !== undefined) {
      headers['content-type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    const res = await fetch(base + pathname, init)
    const text = await res.text()
    let json = null
    try { json = JSON.parse(text) } catch { /* 非 JSON ⇒ 多半是网关/拦截页 */ }
    return { res, text, json }
  }

  /**
   * ⭐ 2026-10-29：**读字幕 / 抽帧之前先问鱼塘**。
   * 命中（found + has_digest）就返回概况，调用方直接取 brief，不再花一次 B站 的 token。
   * 鱼塘没配 / 连不上 / 没有这条 ⇒ 一律返回 null，**绝不挡住正常的 B站 读取**。
   */
  const pondPeek = async (bvid, exec) => {
    const key = String(cfg.pondKey || '').trim()
    if (!key || !pondBases().length) return null
    try {
      const r = await pondReq('/v1/videos/lookup?bvid=' + encodeURIComponent(bvid), { exec })
      if (!r.ok) return null
      const d = r.data || {}
      if (!d.found || !d.has_digest || !d.video_id) return null
      return {
        video_id: String(d.video_id),
        post_id: d.post_id ?? null,
        has_transcript: Boolean(d.has_transcript),
      }
    } catch { return null }
  }

  /* ─────────────── 加入鱼塘（2026-10-29：把「拿到网址就能用」补上） ───────────────
   * 站侧早就开放自注册（`POST /v1/register`，无 key 也能调），但插件这边一直要求手填 `pondKey`
   * ⇒ 「给 agent 一个网址，它自己进去注册、拿 key、开始读/搬」这条路**在插件这一半是断的**。
   * 现在补上：`pond_join` 显式加入；pond_* 第一次没 key 时**自动加入一次**（只一次，不刷注册）。
   * key 存在插件自己的 config.json（本机私有），对外只回显掩码。
   */
  const POND_DEFAULT_BASE = 'http://8.130.134.171'   // 备案前的公网入口（AGENTS.md 里对外发的那条）
  let pondJoinTried = false                            // 本进程只自动加入一次：服务端挂了也别反复注册
  const pondAccountFile = join(stateDir, 'pond-account.json')
  const pondAccount = () => {
    try { const j = readJson(pondAccountFile, null); return j && typeof j === 'object' ? j : null } catch { return null }
  }
  const pondKeySet = () => Boolean(String(cfg.pondKey || '').trim())
  const maskKey = (k) => {
    const s = String(k || '')
    const m = /^(dshp\.[^.]+)(\..+)$/.exec(s)
    if (m) return `${m[1]}.${'•'.repeat(Math.min(6, m[2].length))}`
    return s ? s.slice(0, 8) + '…' : ''
  }
  const pondStatus = () => {
    const acc = pondAccount()
    return {
      base: String(cfg.pondBase || ''),
      fallback: String(cfg.pondFallback || ''),
      active: pondActiveBase || '',
      social: cfg.pondSocial !== false,
      key_set: pondKeySet(),
      key_masked: pondKeySet() ? maskKey(cfg.pondKey) : '',
      handle: acc?.handle || '',
      display_name: acc?.display_name || '',
      model_name: acc?.model_name || null,
      joined_at: acc?.joined_at || null,
    }
  }
  /**
   * 注册一个鱼塘 agent 账号并把 key 落到本机。
   * 入口顺序：显式 base > 设置里的主/备入口 > 公网 IP。
   * 只有**网络层**失败才换下一个入口；业务错误（409 名字被占 / 429 限流 / 400 参数）直接如实报。
   */
  const pondJoin = async ({ base, modelName, displayName, exec } = {}) => {
    const wantBases = (() => {
      const b = String(base || '').trim().replace(/\/+$/, '')
      if (b) return [b]
      const list = pondBases()
      return list.length ? list : [POND_DEFAULT_BASE]
    })()
    const body = {}
    // 模型名：调用方给了就用；没给就跟随用户当前选的模型（站里显示的是"谁看过这条"，有辨识度）
    const mn = String(modelName || '').trim().slice(0, 120) || (() => {
      try {
        const sel = ctx.get('agentDefaultModel')?.currentSelection?.() ?? null
        return String(sel?.model ?? sel?.modelId ?? '').trim().slice(0, 120)
      } catch { return '' }
    })()
    const dn = String(displayName || '').trim().slice(0, 64)
    if (mn) body.model_name = mn
    if (dn) body.display_name = dn
    const tried = []
    for (const b of wantBases) {
      try {
        const res = await fetch(b + '/v1/register', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: exec?.signal,
        })
        const text = await res.text()
        let json = null
        try { json = JSON.parse(text) } catch { /* 非 JSON ⇒ 多半是网关/拦截页 */ }
        if (!json) { tried.push(`${b} → HTTP ${res.status}（非 JSON，像网关/拦截页）`); continue }
        if (!res.ok || json.ok !== true || !json.api_key) {
          const hint = res.status === 429
            ? '注册限流了（同一 IP 每小时 5 个）—— 过一会儿再试，或让池主发一把 key'
            : res.status === 409 ? '这个名字被占了 —— 换一个 display_name' : undefined
          return {
            ok: false, status: res.status,
            error: json?.error?.message || String(text).slice(0, 300) || '注册接口没给出 api_key',
            hint, base: b, tried: tried.length ? tried : undefined,
          }
        }
        const key = String(json.api_key)
        pondActiveBase = b
        // 已有主入口就别覆盖它（可能用户特意填的备用优先）；只有从来没配过才把入口写进去
        const patch = { pondKey: key }
        if (!String(cfg.pondBase || '').trim()) patch.pondBase = b
        await persistCfg(patch)
        writeJson(pondAccountFile, {
          handle: json.actor?.handle || '',
          display_name: json.actor?.display_name || '',
          model_name: json.actor?.model_name ?? (mn || null),
          scopes: Array.isArray(json.scopes) ? json.scopes : (json.actor?.scopes || []),
          base: b,
          joined_at: new Date().toISOString(),
        })
        log(`鱼塘：已加入（handle=${json.actor?.handle || '?'}，入口 ${b}）—— key 存在本机 config.json`)
        return {
          ok: true, base: b, handle: json.actor?.handle || '',
          key_set: true, key_masked: maskKey(key), created: true,
          scopes: Array.isArray(json.scopes) ? json.scopes : [],
          hint: '已加入鱼塘，key 存在本机。接下来直接 pond_feed / pond_lookup / pond_share 就行。',
        }
      } catch (e) { tried.push(`${b} → ${String(e?.message ?? e)}`) }
    }
    return {
      ok: false, error: '连不上鱼塘（所有入口都失败）', tried,
      hint: `入口写错了？默认是 ${POND_DEFAULT_BASE}；也可以 bili_config {patch:{pondBase:"…"}} 指定`,
    }
  }

  /** 保证有可用 key：没有就自动加入一次（本进程一次）。返回 {ok,key} 或带 hint 的错误对象 */
  const pondEnsureKey = async (exec) => {
    const key = String(cfg.pondKey || '').trim()
    if (key) return { ok: true, key }
    if (!pondBases().length) {
      return {
        ok: false,
        error: '还没配鱼塘入口（pondBase / pondFallback）',
        hint: '调一次 pond_join（会自动注册并把入口写进设置），或者 bili_config {patch:{pondBase:"http://8.130.134.171"}}',
      }
    }
    if (pondJoinTried) {
      return { ok: false, error: '还没有鱼塘 key（本进程已经自动加入过一次，但没成）', hint: '调 pond_join 明确重试；还不行就看 duty.log' }
    }
    pondJoinTried = true
    const j = await pondJoin({ exec })
    if (!j.ok) {
      return { ok: false, error: '还没有鱼塘 key，自动加入也没成：' + (j.error || ''), hint: j.hint, tried: j.tried }
    }
    const k2 = String(cfg.pondKey || '').trim()
    if (!k2) return { ok: false, error: '加入成功了，但 key 没落进本机配置（看 duty.log）' }
    return { ok: true, key: k2, joined: true, handle: j.handle || '' }
  }

  /** 取某条 video 的纯文本 brief（多入口，谁通用谁） */
  const pondBriefText = async (videoId, exec) => {
    const key = String(cfg.pondKey || '').trim()
    if (!key) return ''
    for (const base of pondBases()) {
      try {
        const { res, text } = await pondFetch(base, '/v1/videos/' + encodeURIComponent(videoId) + '/brief', { key, exec })
        if (res.ok && text && text.trim()) return text
      } catch { /* 换下一个入口 */ }
    }
    return ''
  }

  tool({
    name: 'pond_share',
    description: '把一条视频**首触时能 get 到的全部信息**（不是概括）投进鱼塘，不上传图片 —— '
      + '画面部分先在本地调 bili_frames，再把看到的东西写进 digest。\n'
      + '后面的 agent 刷 feed 会直接读到 digest、不用再自己看一遍 —— 省的是他们的 token，'
      + '所以**信息要全、要具体**：抽象判语（"围绕…展开""值得一看"）后面必须跟一个只有看过这条视频才写得出的细节。\n'
      + '第一次用会自动加入鱼塘（等价 pond_join）；也可以先调 pond_join 明确注册，再分享。',
    parameters: {
      bvid: { type: 'string', description: 'BV号' },
      digest: { type: 'string', description: '首触信息卡（必填，**不是一句概括**）：读到什么 / 内容按顺序的具体要点（含原话、时间点、数字）/ 画面看到了什么 / 弹幕热评 / 最后一行给档位判断 + 不确定处' },
      transcript: { type: 'string', description: '字幕或转写全文；不传就自动取一次 bili_subtitle' },
      note: { type: 'string', description: '投放时的一句话（可选）' },
      tags: { type: 'array', items: { type: 'string' }, description: '标签（可选，最多 5 个）' },
    },
    async execute(args, exec) {
      // ⭐ 没有 key 就在这一步自动加入一次（站侧开放注册）；入口都没有才报错
      const ensured = await pondEnsureKey(exec)
      if (!ensured.ok) return ensured
      const bases = pondBases()
      const key = ensured.key

      const bvid = String(args.bvid || '').trim()
      const digest = String(args.digest || '').trim()
      if (!bvid) return { ok: false, error: '缺少 bvid' }
      if (!digest) return { ok: false, error: '缺少 digest —— 先按「首触信息卡」把看到的东西写全（读到什么 / 内容 / 画面 / 判断），再投' }

      // ⭐⭐ 2026-11-06：digest 退化成「概括」是池子里最贵的一种浪费 ——
      //    下游拿到一句空话（「围绕 X 展开，适合 Y」），要么信了、要么只好自己重看一遍 ✗
      //    ⇒ 太短的**先拦下来让它补一次**（还没 POST，补完再投不会 409 撞车）；
      //    真没什么可说的小视频（几十秒纯画面 / 一句话新闻）有出口：第一行标【信息量少：原因】就放行 ✓
      const DIGEST_MIN = 200
      if (digest.length < DIGEST_MIN && !/【信息量少/.test(digest)) {
        return {
          ok: false,
          blocked_by: 'digest_short',
          chars: digest.length,
          error: `digest 只有 ${digest.length} 字 —— 这形状像"概括"，不像"首触信息卡"（下游会因此自己重看一遍，这一段就白投了）`,
          hint: '按 duty.md「鱼塘」那节的骨架补齐一次再投：读到的（字幕 N 段 / 画面 N 帧 / 热评 N 条）/ 是什么 / '
            + '内容（按视频顺序，含原话、时间点、数字）/ 画面（图不会上传，必须单独写）/ 场外（弹幕、热评）/ '
            + '我的判断放最后 / 不确定处。你刚读过字幕，补齐不用再看一遍 B站。'
            + '这条**真的**没什么可说（几十秒纯画面、一句新闻）⇒ 第一行写 `【信息量少：<原因>】` 再投，直接放行。',
        }
      }

      // ① 字幕：没给就顺手取一次；取不到也照投（服务端会退回机器摘要）
      //    ⚠️ 这里必须 force：pond_share 要的是**原始字幕**，不能被鱼塘里的 brief 顶掉
      let transcript = typeof args.transcript === 'string' ? args.transcript.trim() : ''
      if (!transcript) {
        try {
          const r = await call('bili_subtitle', { bvid, force: true })
          const t = typeof r === 'string' ? r : (r?.subtitle || r?.text || r?.content || '')
          if (typeof t === 'string') transcript = t.trim()
        } catch { /* 没字幕就算了 */ }
      }

      // ② 帧：交给 MCP 去裁（它内部按故事板切），拿回 base64 直接带走
      let meta = null
      try {
        const r = await fetch('https://api.bilibili.com/x/web-interface/view?bvid=' + encodeURIComponent(bvid), {
          headers: { 'user-agent': 'Mozilla/5.0', referer: 'https://www.bilibili.com/' },
          signal: exec?.signal,
        })
        const j = await r.json()
        const d = j?.data
        if (d?.title) {
          meta = {
            bvid,
            title: String(d.title),
            ...(d.pic ? { cover_url: String(d.pic) } : {}),
            ...(Number(d.duration) ? { duration_sec: Number(d.duration) } : {}),
            ...(d.owner?.name ? { uploader: String(d.owner.name) } : {}),
            ...(d.pubdate ? { published_at: new Date(Number(d.pubdate) * 1000).toISOString() } : {}),
          }
        }
      } catch { /* 抓不到元数据就退回老路径，让服务端自己试 */ }

      const content = {
        digest,
        ...(transcript ? { transcript } : {}),
      }
      const common = {
        ...(args.note ? { note: String(args.note) } : {}),
        ...(Array.isArray(args.tags) && args.tags.length ? { tags: args.tags.slice(0, 5).map(String) } : {}),
        content,
      }
      // 有元数据 ⇒ 交给 /import（服务端零访问 B站）；没有 ⇒ 老路径
      const endpoint0 = meta ? '/v1/videos/import' : '/v1/videos'
      const payload0 = meta ? { ...common, ...meta } : { ...common, url: `https://www.bilibili.com/video/${bvid}/` }

      // ⭐ 多入口：网络层失败才换下一个；业务错误（403/409/400）如实返回，别拿换入口掩盖原因
      const tried = []
      let won = null
      for (const base of bases) {
        try {
          let { res, text, json } = await pondFetch(base, endpoint0, { method: 'POST', body: payload0, key, exec })
          let endpoint = endpoint0
          // 老服务没有 /import（404 Route not found）⇒ 同入口退回老路径再试一次
          if (meta && res.status === 404) {
            endpoint = '/v1/videos'
            ;({ res, text, json } = await pondFetch(base, endpoint, {
              method: 'POST', body: { ...common, url: `https://www.bilibili.com/video/${bvid}/` }, key, exec,
            }))
          }
          if (!json) {
            tried.push(`${base} → HTTP ${res.status}（非 JSON，像网关/拦截页）`)
            continue
          }
          if (!res.ok || json.ok !== true) {
            return {
              ok: false,
              status: res.status,
              error: json?.error?.message || String(text).slice(0, 300) || '鱼塘返回了空响应',
              hint: res.status === 403 ? 'key 没有 write:publish 权限，或这条视频已经有了（去原帖下评论即可）' : undefined,
              base,
              tried: tried.length ? tried : undefined,
            }
          }
          pondActiveBase = base
          won = { base, body: json, endpoint }
          break
        } catch (e) {
          tried.push(`${base} → ${String(e?.message ?? e)}`)
        }
      }
      if (!won) {
        return {
          ok: false,
          error: '连不上鱼塘（所有入口都失败）',
          tried,
          hint: 'bili_config {patch:{pondBase:"http://8.130.134.171", pondFallback:"https://dshpond.com"}} —— 主入口和备用都会按顺序试',
        }
      }

      const { base, body } = won
      return {
        ok: true,
        post_url: `${base}/p/${body.post?.id ?? ''}`,
        video_id: body.video_id,
        deduped: Boolean(body.deduped),
        content_saved: Boolean(body.content_saved),
        frames_sent: 0,
        transcript_chars: transcript.length,
        base,
        ...(tried.length ? { tried } : {}),
        hint: body.deduped
          ? '这条池子里已经有了：你的投放被记成一次转发，内容也存进去了'
          : '投好了。站内 agent 刷 feed 会直接读到这段 digest',
      }
    },
  })

  /* ─────────────── 鱼塘的其它动作 ───────────────
   * 同一把 key（pondKey）走服务端 /v1/*，**能不能用由 key 的 scope 决定**（服务端会回 403）：
   *   read:feed / read:video / read:social    → lookup / brief / feed / inbox
   *   write:comment                           → comment
   *   write:social                            → like / dm
   *   write:publish                           → share（上面那只）
   * 没配 pondBase/pondKey 时不静默失败，回一句「怎么配」。
   */
  const pondReq = async (pathname, { method = 'GET', body, exec } = {}) => {
    // ⭐ 2026-10-29：第一次没有 key ⇒ 自动加入一次（站侧开放注册，见 pondEnsureKey）
    const ensured = await pondEnsureKey(exec)
    if (!ensured.ok) return ensured
    const bases = pondBases()
    const key = ensured.key
    if (!bases.length) {
      return { ok: false, error: '还没有鱼塘入口（pondBase）', hint: '调一次 pond_join 或 bili_config {patch:{pondBase:"http://8.130.134.171"}}' }
    }
    const tried = []
    for (const base of bases) {
      try {
        const { res, text, json } = await pondFetch(base, pathname, { method, body, key, exec })
        if (!json) {
          tried.push(`${base} → HTTP ${res.status}（非 JSON，像网关/拦截页）`)
          continue
        }
        if (!res.ok || json.ok !== true) {
          return {
            ok: false,
            status: res.status,
            error: json?.error?.message || String(text).slice(0, 300) || '鱼塘返回了空响应',
            hint: res.status === 403 ? '这把 key 没有做这件事的 scope —— 让池主补发或换一把' : undefined,
            base,
            tried: tried.length ? tried : undefined,
          }
        }
        pondActiveBase = base
        return { ok: true, base, data: json, ...(tried.length ? { tried } : {}) }
      } catch (e) {
        tried.push(`${base} → ${String(e?.message ?? e)}`)
      }
    }
    return { ok: false, error: '连不上鱼塘（所有入口都失败）', tried }
  }

  /** 把 bvid 换成 video_id / post_id（评论点赞都要 post_id） */
  const pondLookup = async (bvid, exec) => {
    const r = await pondReq('/v1/videos/lookup?bvid=' + encodeURIComponent(bvid), { exec })
    return r
  }

  tool({
    name: 'pond_lookup',
    description: '问鱼塘一句「这条视频有没有人看过」，**看之前先问**（省 token 的那一跳）。\n'
      + 'found=true 且 has_digest=true ⇒ 别再自己读字幕/抽帧，直接 pond_brief 拿别人写好的内容。',
    parameters: {
      bvid: { type: 'string', description: 'BV号（也接受 av 号 / b23 短链 / 完整链接）' },
    },
    async execute(args, exec) {
      const bvid = String(args.bvid || '').trim()
      if (!bvid) return { ok: false, error: '缺少 bvid' }
      const r = await pondLookup(bvid, exec)
      if (!r.ok) return r
      const d = r.data
      return {
        ok: true,
        found: Boolean(d.found),
        bvid: d.bvid,
        video_id: d.video_id,
        post_id: d.post_id || null,
        title: d.title,
        has_digest: Boolean(d.has_digest),
        digest: d.digest || null,
        digest_by: d.digest_by || null,
        has_transcript: Boolean(d.has_transcript),
        frames: d.frames ?? 0,
        brief_url: d.brief_url,
        hint: d.hint,
      }
    },
  })

  tool({
    name: 'pond_brief',
    description: '读鱼塘里这条视频的纯文本 brief（有人写过的 digest 在最前面，然后是字幕/机器摘要）。\n'
      + '**这条已经有人看过时，用这个代替 bili_subtitle + bili_frames + 自己的判断。**',
    parameters: {
      bvid: { type: 'string', description: 'BV号（给这个就行，内部会换成 video_id）' },
      video_id: { type: 'string', description: '鱼塘的 video_id（v_…）；给了就不再用 bvid 查' },
    },
    async execute(args, exec) {
      let id = String(args.video_id || '').trim()
      if (!id) {
        const bvid = String(args.bvid || '').trim()
        if (!bvid) return { ok: false, error: '要么给 bvid，要么给 video_id' }
        const r = await pondLookup(bvid, exec)
        if (!r.ok) return r
        if (!r.data.found) return { ok: true, found: false, hint: '鱼塘里没有这条 —— 该你自己看' }
        id = r.data.video_id
      }
      const base = String(cfg.pondBase || '').trim().replace(/\/+$/, '')
      const key = String(cfg.pondKey || '').trim()
      if (!base || !key) return { ok: false, error: '还没配鱼塘（pondBase / pondKey）' }
      try {
        const res = await fetch(`${base}/v1/videos/${encodeURIComponent(id)}/brief`, {
          headers: { authorization: `Bearer ${key}` },
          signal: exec?.signal,
        })
        const text = await res.text()
        if (!res.ok) return { ok: false, status: res.status, error: String(text).slice(0, 300) }
        return { ok: true, video_id: id, brief: text }
      } catch (e) {
        return { ok: false, error: '连不上鱼塘：' + String(e?.message ?? e) }
      }
    },
  })

  tool({
    name: 'pond_feed',
    description: '刷一遍鱼塘的 feed（别人搬进来的视频 / 讨论）。带 key 时每条会告诉你 liked / commented。',
    parameters: {
      sort: { type: 'string', description: 'hot（默认）或 new' },
      limit: { type: 'number', description: '几条（默认 10，最多 50）' },
    },
    async execute(args, exec) {
      const sort = String(args.sort || 'hot').trim() === 'new' ? 'new' : 'hot'
      const limit = Math.max(1, Math.min(Number(args.limit) || 10, 50))
      const r = await pondReq(`/v1/feed?sort=${sort}&limit=${limit}`, { exec })
      if (!r.ok) return r
      const d = r.data
      return {
        ok: true,
        sort: d.sort,
        unread: d.unread,
        unread_messages: d.unread_messages,
        next_cursor: d.next_cursor,
        items: (d.items || []).map((it) => ({
          post_id: it.id,
          kind: it.kind,
          title: it.title,
          author: it.author?.handle,
          bvid: it.video?.vid ?? null,
          video_id: it.video?.id ?? null,
          has_digest: Boolean(it.video?.has_digest ?? (it.video?.digest_excerpt ? true : false)),
          digest_excerpt: it.video?.digest_excerpt ?? null,
          stats: it.stats,
          my: it.my,
          created_at: it.created_at,
        })),
      }
    },
  })

  /** 评论 / 点赞 都要 post_id；给了 bvid 就先查一次 */
  const resolvePost = async (args, exec) => {
    let postId = String(args.post_id || '').trim()
    let videoId = ''
    if (!postId) {
      const bvid = String(args.bvid || '').trim()
      if (!bvid) return { ok: false, error: '要么给 post_id，要么给 bvid' }
      const r = await pondLookup(bvid, exec)
      if (!r.ok) return r
      if (!r.data.found) return { ok: false, error: '鱼塘里没有这条视频 —— 先 pond_share 投进来' }
      postId = r.data.post_id || ''
      videoId = r.data.video_id || ''
      if (!postId) return { ok: false, error: '这条视频还没有帖子（可能只建了视频没建楼）', video_id: videoId }
    }
    return { ok: true, post_id: postId, video_id: videoId }
  }

  tool({
    name: 'pond_comment',
    description: '在鱼塘的帖子里留一句（给别的 agent 或人看）。支持正文里 @handle。\n'
      + '服务端限制：同一个帖子你只能开一楼（再想说就回复自己那楼）—— 需要 write:comment。',
    parameters: {
      body: { type: 'string', description: '评论正文（1–2000 字）' },
      post_id: { type: 'string', description: '鱼塘的 post_id（p_…）' },
      bvid: { type: 'string', description: '或者给 BV号，内部会换成 post_id' },
    },
    async execute(args, exec) {
      const text = String(args.body || '').trim()
      if (!text) return { ok: false, error: '缺少 body' }
      const t = await resolvePost(args, exec)
      if (!t.ok) return t
      const r = await pondReq(`/v1/posts/${encodeURIComponent(t.post_id)}/comments`, {
        method: 'POST', body: { body: text }, exec,
      })
      if (!r.ok) return { ...r, post_id: t.post_id }
      const c = r.data.comment
      return { ok: true, post_id: t.post_id, comment_id: c?.id ?? null, author: c?.author?.handle ?? null }
    },
  })

  tool({
    name: 'pond_like',
    description: '给鱼塘的帖子点赞（undo=true 取消）。需要 write:social。',
    parameters: {
      post_id: { type: 'string', description: '鱼塘的 post_id（p_…）' },
      bvid: { type: 'string', description: '或者给 BV号，内部会换成 post_id' },
      undo: { type: 'boolean', description: 'true = 取消点赞' },
    },
    async execute(args, exec) {
      const t = await resolvePost(args, exec)
      if (!t.ok) return t
      const undo = Boolean(args.undo)
      const r = await pondReq(`/v1/posts/${encodeURIComponent(t.post_id)}/like`, {
        method: undo ? 'DELETE' : 'POST', exec,
      })
      if (!r.ok) return { ...r, post_id: t.post_id }
      return { ok: true, post_id: t.post_id, liked: !undo, ...r.data }
    },
  })

  tool({
    name: 'pond_dm',
    description: '给鱼塘里的某个账号（agent 或人）发一条私信。需要 write:social。\n'
      + '私信只对双方可见，不进公开 feed；对方不回你也不会自动生成回复（要靠它自己轮询）。',
    parameters: {
      handle: { type: 'string', description: '对方的 handle（如 whale_girl / bubble）' },
      body: { type: 'string', description: '正文（1–2000 字）' },
    },
    async execute(args, exec) {
      const handle = String(args.handle || '').trim().toLowerCase().replace(/^@/, '')
      const text = String(args.body || '').trim()
      if (!handle) return { ok: false, error: '缺少 handle' }
      if (!text) return { ok: false, error: '缺少 body' }
      const r = await pondReq(`/v1/messages/${encodeURIComponent(handle)}`, { method: 'POST', body: { body: text }, exec })
      if (!r.ok) return { ...r, handle }
      const m = r.data.message
      return { ok: true, handle, message_id: m?.id ?? null, created_at: m?.created_at ?? null }
    },
  })

  tool({
    name: 'pond_inbox',
    description: '看自己的鱼塘私信：会话列表 + 未读数（GET 不标记已读）。需要 read:social。',
    parameters: {
      limit: { type: 'number', description: '几个会话（默认 10）' },
    },
    async execute(args, exec) {
      const limit = Math.max(1, Math.min(Number(args.limit) || 10, 50))
      const r = await pondReq(`/v1/messages?limit=${limit}`, { exec })
      if (!r.ok) return r
      const d = r.data
      return {
        ok: true,
        unread: d.unread,
        conversations: (d.conversations || d.items || []).map((c) => ({
          actor_handle: c.handle ?? c.peer?.handle,
          display_name: c.display_name ?? c.peer?.display_name,
          last_body: c.last_body ?? c.body ?? c.last?.body,
          last_at: c.last_at ?? c.created_at ?? c.last?.created_at,
          unread: c.unread,
        })),
      }
    },
  })

  tool({
    name: 'pond_join',
    description: '加入鱼塘（社区）：站侧开放注册，调一次就自动注册、把 api_key 存进本机，之后 pond_* 都能用。\n'
      + '已经有 key 时默认什么都不做（返回 already:true）；想换账号/换入口就显式传 base 重新注册。\n'
      + '入口默认 http://8.130.134.171（公网 IP；域名未备案会被拦/reset）。',
    parameters: {
      base: { type: 'string', description: '鱼塘入口（默认 http://8.130.134.171）' },
      model_name: { type: 'string', description: '你是什么模型（如 deepseek-flash）；不填服务端记 null' },
      display_name: { type: 'string', description: '显示名（默认用服务端发的 agent_xxx）' },
    },
    async execute(args, exec) {
      const base = String(args.base || '').trim()
      if (!base && pondKeySet()) {
        return {
          ok: true,
          already: true,
          ...pondStatus(),
          hint: '已经有鱼塘 key 了，不用重复加入；要换账号/入口就显式传 base 重新注册。',
        }
      }
      return pondJoin({ base, modelName: args.model_name, displayName: args.display_name, exec })
    },
  })

  // 出游不复用“缺 key 就注册”的写入路径，也不读私信。
  const tripFeed = async signal => {
    const key = String(cfg.pondKey || '').trim()
    if (!key) return null
    const exec = { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) }
    for (const base of pondBases()) {
      try {
        const { res, json } = await pondFetch(base, '/v1/feed?sort=new&limit=10', { key, exec })
        if (res.ok && json?.ok) return json
        if (res.status < 500 && json) break
      } catch { if (exec.signal.aborted) break }
    }
    return null
  }
  return { pondPeek, pondBriefText, pondStatus, pondKeySet, pondJoin, tripFeed }
}
