import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { hostText, modelError, modelRoute, modelOptions } from './postcard-model.mjs'
import { readJson, writeJson } from './state.mjs'

// 明信片使用独立的模型选择，不挂接工具，不修改 DSH 默认模型。
export function createRuntime({ ctx, cfg, stateDir, pluginDir, log }) {
  /**
   * ⭐⭐ 2026-10-19（主人："改一下，让他的 dsh 直接弄好不行吗"）：**自己去把 dsh 找出来，别让用户手填**。
   *   桌面版（Electron）不是 npm -g 装的、`dsh` 也不在 PATH 上 ⇒ 老逻辑只猜三个固定位置，猜不到就让用户填 `dshBin` ✗
   *   ⇒ 现在从近到远挨个试，最后**在应用目录里做一次有界递归搜索**（只认 `dsh/lib/bin.js`，最多几千个目录就收手）。
   */
  const findDshCli = () => {
    // ① 用户显式填的
    const explicit = String(cfg.dshBin || '').trim()
    if (explicit && existsSync(explicit)) return explicit
    // ② 让 Node 的解析器替我们找（web profile / 桌面版 app 目录，两条路都可能命中）
    try {
      const req = createRequire(import.meta.url)
      for (const spec of ['@deepseek-ai/dsh/lib/bin.js', '@deepseek-ai/dsh']) {
        try { const p = req.resolve(spec); if (p && existsSync(p)) return p } catch { /* 换下一个 */ }
      }
    } catch { /* 解析器不可用就跳过 */ }
    // ③ npm 全局 / POSIX 常见位置
    for (const g of [
      join(process.env.APPDATA || '', 'npm', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'),
      join(process.env.ProgramFiles || '', 'nodejs', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'),
      '/usr/local/lib/node_modules/@deepseek-ai/dsh/lib/bin.js',
      '/usr/lib/node_modules/@deepseek-ai/dsh/lib/bin.js',
    ].filter(Boolean)) if (existsSync(g)) return g
    // ④ 桌面版：在应用目录里有界搜一遍
    const roots = []
    if (process.resourcesPath) roots.push(process.resourcesPath)
    try { roots.push(join(dirname(process.execPath), 'resources')) } catch { /* 没有就算了 */ }
    const tried = []
    for (const root of roots) {
      if (!root || tried.includes(root) || !existsSync(root)) continue
      tried.push(root)
      const hit = scanForDsh(root, 0, { n: 0 })
      if (hit) return hit
    }
    return ''
  }
  // 有界递归：深度 ≤ 7、最多翻 4000 个目录（桌面版 resources 里目录不小，别再往上加了）
  const scanForDsh = (dir, depth, budget) => {
    if (depth > 7 || budget.n > 4000) return ''
    let ents = []
    try { ents = readdirSync(dir, { withFileTypes: true }) } catch { return '' }
    for (const d of ents) {
      if (!d.isDirectory()) continue
      if (++budget.n > 4000) return ''
      const p = join(dir, d.name)
      if (d.name === 'dsh') {
        const bin = join(p, 'lib', 'bin.js')
        if (existsSync(bin)) return bin
      }
      const hit = scanForDsh(p, depth + 1, budget)
      if (hit) return hit
    }
    return ''
  }

  // ⭐ 2026-10-19：以前找不到 dsh 就退到裸 `dsh` 硬跑 ⇒ 必然 spawn 失败、只留 exit 1 + 乱码。
  //    现在先看 PATH 里到底有没有它：**没有就明确返回 missing**（调用方会停下来说清楚），
  //    有才允许"最后一招"（有些人是手动配过 PATH 的 npm 全局）✓
  // ⭐ 2026-10-23 安全加固（审计点名第一条）：**绝不把提示词交给 shell 执行** ✗
  //    以前找不到 dsh 就返回 { shell: true } 并把 prompt 当参数传进去 ⇒ cmd.exe 会解析 & | ^ 等符号
  //    ⇒ 配置里的关键词/路径一带这些字符，就是**命令注入面**。改成在 PATH 里解析出绝对路径、shell:false ✓
  const findOnPath = (names) => {
    const dirs = String(process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':')
    for (const d of dirs) {
      const dir = d.replace(/^"|"$/g, "").trim()
      if (!dir) continue
      for (const n of names) {
        const p = join(dir, n)
        try { if (existsSync(p)) return p } catch { /* 坏路径跳过 */ }
      }
    }
    return ''
  }

  const hasDshOnPath = () => {
    const exts = process.platform === 'win32' ? ['', '.cmd', '.exe', '.bat', '.ps1'] : ['']
    const dirs = String(process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':')
    for (const d of dirs) {
      const dir = d.replace(/^"|"$/g, '').trim()
      if (!dir) continue
      for (const e of exts) {
        try { if (existsSync(join(dir, 'dsh' + e))) return true } catch { /* 忽略坏路径 */ }
      }
    }
    return false
  }

  let autoDshLogged = ''
  // ⭐ 缓存：设置页每 5 秒拉一次 /status，不能让"找不到时的递归搜索"每 5 秒跑一遍
  let dshCliCache = { v: null, at: 0 }
  const dshCliCached = () => {
    const now = Date.now()
    if (dshCliCache.bin === cfg.dshBin && dshCliCache.v !== null && now - dshCliCache.at < 60_000) return dshCliCache.v
    const v = findDshCli()
    dshCliCache = { v, at: now, bin: cfg.dshBin }
    return v
  }
  const resolveDsh = () => {
    const cli = dshCliCached()
    if (cli) {
      const explicit = String(cfg.dshBin || '').trim()
      if (cli !== explicit && autoDshLogged !== cli) {
        autoDshLogged = cli
        log(`自动找到 dsh：${cli}（不用手填 dshBin 了）`)
      }
      return { command: process.execPath, args: [cli], shell: false }
    }
    // ⚠️ 走到这儿就是真找不到 —— 一定要出声（静默失败比报错更坏）
    // ⭐ 2026-10-19（一位桌面版用户的 duty.log）：以前这里**照样返回 `dsh`** ⇒ 那一轮必然 spawn 失败、
    //    只留一句 exit 1 和 `'dsh' 不是内部或外部命令` 的乱码 ⇒ 用户完全不知道该怎么办 ✗
    // ⭐ 但也不能一味"判死"：有些人的 PATH 里确实有 dsh（例如手动配过 PATH 的 npm 全局）
    //    ⇒ 保留**最后一招**：用 PATH 里那个试一次（日志说明白），失败时报告里也会写清原因 ✓
    const hint = '已经把常见位置和应用目录都翻过一遍了。可以手动把「dsh 路径」填成 <应用目录>/…/@deepseek-ai/dsh/lib/bin.js，或改用 npm 装的 dsh'
    if (!hasDshOnPath()) {
      log('⚠️ 找不到 dsh（常见位置、应用目录、PATH 里都没有）⇒ ' + hint)
      return { missing: true, hint }
    }
    // ⭐ 安全加固：在 PATH 里解析成绝对路径再用（shell:false）—— 绝不 shell:true 拼字符串 ✗
    const onPath = findOnPath(process.platform === 'win32' ? ['dsh.cmd', 'dsh.exe', 'dsh.bat', 'dsh'] : ['dsh'])
    if (onPath) {
      log('⚠️ 没在常见位置找到 dsh，改用 PATH 里那份（绝对路径、不经 shell）：' + onPath)
      return { command: onPath, args: [], shell: false, fallback: true, hint }
    }
    log('⚠️ 找不到 dsh（常见位置、应用目录、PATH 里都没有）⇒ ' + hint)
    return { missing: true, hint }
  }
  function resolvePluginDsh(profile) {
    if (profile === 'desktop' && process.versions.electron && process.resourcesPath) {
      // 桌面版自带的 CLI 才能管理 desktop，并会使用应用捆绑的 pnpm。
      const entry = join(process.resourcesPath, 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'cli.js')
      if (existsSync(entry)) return { command:process.execPath, args:['--expose-internals', entry], shell:false }
    }
    return resolveDsh()
  }
  // ⭐⭐ 2.0.5（issue #96 / PR #97 思路）：把「值班轮专用 profile」铺到 <DSH_HOME>/profiles/bili-duty/
  //    · 组成 = dsh-base + dsh-headless + 我们那层 cordis.patch.yml（关掉 fs / shell / web / subagent / skill…）
  //    · 铺不上就明确退回 headless，并在日志里说清"这一轮不是最小权限"（失败要出声）
  let dutyProfileState = 'unknown'   // ok / missing / failed
  const dutyProfileDir = join(dirname(stateDir), 'profiles', 'bili-duty')
  const ensureDutyProfile = () => {
    try {
      const src = join(pluginDir, 'profile-template', 'bili-duty')
      if (!existsSync(src)) { dutyProfileState = 'missing'; return false }
      mkdirSync(dirname(dutyProfileDir), { recursive: true })
      // 每次启动都覆盖（模板很小；这是安全边界，用户改它也会被覆盖）
      cpSync(src, dutyProfileDir, { recursive: true, force: true })
      dutyProfileState = existsSync(join(dutyProfileDir, 'cordis.patch.yml')) ? 'ok' : 'failed'
      return dutyProfileState === 'ok'
    } catch (e) {
        dutyProfileState = 'failed'
        const why = String(e?.message ?? e)
        // ⭐ #136：铺不上很常见（杀软锁文件 / OneDrive 同步 / 长路径），但别只丢一句「退回 headless」
        log('⚠️ 最小权限 profile 铺不上：' + why)
        log('   目标目录：' + dutyProfileDir)
        log('   常见原因：杀软或 OneDrive 正在占用、盘符长路径、目标被别的进程锁住')
        log('   ⚠️ 这一轮只能用 headless（权限更大：能看到文件系统）—— 修好后重启 dsh 就回到最小权限')
        return false
    }
  }
  // 真正用的 profile：用户手填了别的就尊重；还是老默认 has headless ⇒ 用最小权限那个
  const effectiveProfile = () => {
    const want = String(cfg.headlessProfile || '').trim()
    if (want && want !== 'headless' && want !== 'bili-duty') return want
    return dutyProfileState === 'ok' ? 'bili-duty' : (want || 'headless')
  }
  ensureDutyProfile()
  const ensureOverlay = (tools = null, kind = 'bili') => {
    const file = join(stateDir, !tools ? 'trip-overlay.yml' : kind === 'pond' ? 'pond-overlay.yml' : kind === 'dm' ? 'dm-overlay.yml' : 'headless-overlay.yml')
    const script = join(stateDir, 'mcp_server.py')
    const posix = (p) => String(p).replace(/\\/g, '/')
  // ⭐ 2026-10-23 安全加固（审计点名）：**路径要按 YAML 单引号规则转义** ——
  //    以前直接把路径塞进单引号里，路径带单引号就会把 overlay 拼坏（甚至多出键）✗
  const yq = (v) => "'" + String(v).replace(/'/g, "''") + "'"
    const yml = []
    // ⭐⭐ 2026-10-18（用户 `Elec-Tron-lc` 递来完整报告，逐条核过）：
    //    DSH **0.2.1-rc.2** 的 `@deepseek-ai/dsh-headless` 自带 patch 把三个服务 `disabled: true` 了 ——
    //    `credentials` / `authorization` / `deepseek-account` ⇒ 那一轮既用不了账号模型、也读不到凭证库里的 key
    //    （`resolveApiKey` 退到 env 也没有）⇒ `ACCOUNT_SIGN_IN_REQUIRED` / `NO_ADAPTER: buddy`。
    //    ⭐ 我们的 overlay 是**最后**叠加的一层（bundle → profile → `--patch`）⇒ 在这里把它们打开，
    //    用户什么都不用配（0.2.0 时代没这三条禁用，所以以前不炸）。
    //    ⚠️ 老版本没有这些 id 时 DSH 会把未知条目当无事发生，不会因此起不来。
    for (const id of ['credentials', 'authorization', 'deepseek-account']) {
      yml.push('- id: ' + id, '  disabled: false', '')
    }
    // ⭐⭐ 2026-10-20（社区 PR #50 指出，DSH 0.2.1-rc.2 桌面版实测）：**光开那三个服务还不够** ——
    //    仍然会报 `MISSING_CREDENTIAL: llm-deepseek: no API key for provider route "deepseek-official"`，
    //    因为 headless 的 `agent-default-model` 默认解析到 `deepseek-official`（要 API key），
    //    而"账号登录"的机器没有 key；桌面版是靠 profile 那层 patch 把路由指到 deepseek-account 的，
    //    **我们这一轮的一次性 overlay 没有那一层** ⇒ 还没发请求就死了。
    //    ⇒ overlay 里补一条 agent-default-model，**优先跟随用户当前选的模型**；拿不到就不写（保持原行为）✓
    try {
      const sel = ctx.get('agentDefaultModel')?.currentSelection?.() ?? null
      const selProvider = sel?.provider ?? sel?.providerId
      const selModel = sel?.model ?? sel?.modelId
      if (selProvider && selModel) {
        yml.push(
          '- id: agent-default-model',
          '  config:',
          '    provider: ' + yq(selProvider),
          '    model: ' + yq(selModel),
          ...(sel.reasoningEffort ? ['    reasoningEffort: ' + yq(sel.reasoningEffort)] : []),
          '',
        )
      }
    } catch { /* 老版本没有这个服务 —— 不写就退回原行为 */ }
    if (tools && cfg.overlayMcp) {
      yml.push(
        '- insert:',
        '    - id: mcp-bili-duty',
        "      name: '@deepseek-ai/dsh-mcp-client'",
        '      config:',
        '        serverName: bili-duty',
        '        transport: stdio',
        '        command: ' + yq(posix(cfg.pythonPath || 'python')),
        '        args:',
        '          - ' + yq(posix(script)),
        '        env:',
        '          BILI_MCP_TOOLS: ' + yq(tools.join(',')),
        // ⭐ 鱼塘的 base/key 也走 env（只给这一轮的子进程，不落到全局环境变量里）
        ...(String(cfg.pondBase || '').trim() && String(cfg.pondKey || '').trim()
          ? ['          POND_BASE: ' + yq(String(cfg.pondBase).trim()),
             ...(String(cfg.pondFallback || '').trim() ? ['          POND_FALLBACK: ' + yq(String(cfg.pondFallback).trim())] : []),
             '          POND_KEY: ' + yq(String(cfg.pondKey).trim())]
          : []),
        '',
      )
    }
    try { writeFileSync(file, yml.join('\n'), 'utf8'); return file } catch (e) { log(`写 overlay 失败：${e?.message ?? e}`); return null }
  }

  const writerFile = join(stateDir, 'postcard-model.json')
  function selection() {
    const saved = readJson(writerFile, null)
    return saved && { provider: saved.provider, model: saved.model }
  }
  function modelStatus() {
    const selected = selection()
    const { route, host, problem, providers } = modelRoute(ctx, selected)
    const name = route ? route.provider + ' / ' + route.model : ''
    return { host, name, selected, providers, problem: problem || (!host && dutyProfileState !== 'ok' ? '请重启 DSH 以创建出游配置。' : '') }
  }
  async function saveModel({ provider, model } = {}, lock) {
    const follow = provider === '' && model === ''
    if (!follow) {
      const result = await modelOptions(ctx, provider)
      if (!result.ok) return result
      if (!result.models.some(m => m.id === model)) return { ok: false, error: '请选择该服务商可用的模型。' }
    }
    if (!lock.acquire('save:postcard')) return { ok: false, error: '正在出游或测试，请稍后再保存。' }
    try {
      writeJson(writerFile, follow ? null : { provider, model })
      return { ok: true, writer: modelStatus() }
    } catch { return { ok: false, error: '保存失败，请检查鱼塘目录写入权限。' } }
    finally { lock.release() }
  }
  function model(prompt, { signal, timeout }) {
    signal.throwIfAborted()
    const target = modelRoute(ctx, selection())
    if (target.problem) throw Object.assign(Error(target.problem), { stopJourney: true })
    if (target.host) return hostText(target, prompt, { signal, timeout })
    if (dutyProfileState !== 'ok') throw Error('出游需要最小权限配置，请检查插件日志')
    const dsh = resolveDsh()
    if (dsh.missing) throw Error(dsh.hint)
    const overlay = ensureOverlay()
    if (!overlay) throw Error('生成出游配置失败')
    const args = [...dsh.args, '--profile', 'bili-duty', '--patch', overlay, prompt]
    return new Promise((resolve, reject) => {
      const child = execFile(dsh.command, args, {
        signal, timeout, cwd: stateDir, windowsHide: true, maxBuffer: 256 * 1024,
        env: { ...process.env, DSH_HOME: dirname(stateDir), ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}) },
      }, (err, stdout, stderr) => {
        if (err) reject(modelError({ code: err.killed ? 'timeout' : err.code }, stderr))
        else if (!stdout.trim()) reject(modelError(Error('EMPTY_RESPONSE'), stderr))
        else resolve(stdout.trim())
      })
      child.stdin?.end()
    })
  }
  return { model, modelStatus, saveModel, ensureOverlay, resolveDsh, resolvePluginDsh, effectiveProfile, dutyProfileState, dshCliCached }
}
