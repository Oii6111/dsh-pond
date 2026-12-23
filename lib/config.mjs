import { join } from 'node:path'
import { existsSync, writeFileSync } from 'node:fs'
import { readJson, writeJson } from './state.mjs'
import { DEFAULT_PLAN, normalizePlan } from './departures.mjs'

export function configSchema(z) {
/**
 * 🔴 每个字段都要 `.extra('volatile', true)`：DSH 的 settings.update() 只认 volatile 字段
 *    （`volatileForm(schema)`，见 dsh-settings），没有这个标记写设置时会抛
 *    "Plugin entry … has no volatile fields"。另外两个条件是：
 *    **loader entry 的 id 必须等于命名空间名**（我们 patch 里就是 `bili-scroll`）+ **本模块导出 Config**。
 */
// ⚠️ schemastery 彻底拿不到时，这里会是 undefined —— **插件照常加载**，只是设置页降级
//    （宁可少一个设置页，也不能因为一个 import 让整条插件不激活 ✗）
return !z ? undefined : z.object({
  /** 定量刷：每天最多挑几条 */
  perDay: z.natural().default(5).extra('volatile', true),
  /** 峰谷自动刷（总开关） */
  peakValley: z.boolean().default(false).extra('volatile', true),
  /** 峰谷子开关：中午 / 晚上 */
  noon: z.boolean().default(true).extra('volatile', true),
  night: z.boolean().default(true).extra('volatile', true),
  /** 自动评论 @ 使用者（默认关 —— 会拿用户的号说话，必须他自己开） */
  autoComment: z.boolean().default(false).extra('volatile', true),
  /** ⭐ 私信投递：off=只发评论（现状）· only=只私信（完全不公开评论）· both=评论 + 私信 */
  dmMode: z.string().default('only').extra('volatile', true),
  /** ⭐ 私信发给谁的 UID（数字）。要在 dmMode 不是 off 时填 */
  dmUid: z.natural().default(0).extra('volatile', true),
  /** 本地转写（没字幕的视频用 Whisper 转；默认关，要下模型） */
  transcribe: z.boolean().default(false).extra('volatile', true),
  /** 本地转写用哪个 Whisper 模型（tiny / base / small / medium） */
  asrModel: z.string().default('small').extra('volatile', true),
  /** ⭐ 每轮最多发几条评论（每条里 @ 一次下面那个人）；**有效范围 0–20，口径见 clampPatch**（0 = 不发评论）
   *  ⚠️ 这里故意**不加 `.max(20)`**：schema 校验不过 ⇒ cordis 拒收这条 entry ⇒ **整条插件不激活** ✗
   *     （跟 schemastery 拿不到时的降级同一个道理）—— 范围一律由 clampPatch 在**写**和**读**两头钳。 */
  commentPerRound: z.natural().default(1).extra('volatile', true),
  /** ⭐ 要 @ 谁（B站 昵称）；**留空 = 不发评论** —— 评论存在的意义就是 @ 那一下 */
  mentionName: z.string().default('').extra('volatile', true),
  /** 关注关键词（空了用章程里默认那几组） */
  keywords: z.array(z.string()).default([]).extra('volatile', true),
  /** Python：指向 venv 里的那个最好 */
  pythonPath: z.string().default('python').extra('volatile', true),
  /** dsh 的 bin.js（不填就试自动探测，再退化成 shell 里的 dsh） */
  dshBin: z.string().default('').extra('volatile', true),
  /** headless 那一轮用哪个 profile */
  // ⭐ 2.0.5：默认换成"最小权限 profile"（只有 B站 MCP + 窄口 IO，没有文件系统/命令/联网）
  headlessProfile: z.string().default('bili-duty').extra('volatile', true),
  /** 给那一轮叠一份插件自己的 patch（把 B站 MCP 挂上）—— 用户 profile 一个字都不用改 */
  overlayMcp: z.boolean().default(true).extra('volatile', true),
  /** 跑 headless 时的工作目录 */
  /** ⭐ 人设提示词：使用者想让它怎么说话（比"填工作区"对新手友好得多）· 留空 = 按中性说话 */
  personaPrompt: z.string().default('').extra('volatile', true),
  /** 私信监听：只认主人本人发来的私信，有新消息就回一句 · 2.0 起默认开（查私信不花 token，只有真有人发消息才回一句） */
  dmWatch: z.boolean().default(true).extra('volatile', true),
  /** 私信监听间隔（分钟，最小 3） */
  dmWatchMinutes: z.natural().default(1).extra('volatile', true),
  /** 私信回复每天最多几条（防刷） */
  dmReplyPerDay: z.natural().default(0).extra('volatile', true),
  /** 只回这个 UID（0 = 用「私信发给谁」那个） */
  dmOwnerUid: z.natural().default(0).extra('volatile', true),
  workspace: z.string().default('').extra('volatile', true),
  /** 日报形态：full=完整（现状）· brief=每条一两行 · off=不写报告（只发评论） */
  reportLevel: z.string().default('full').extra('volatile', true),
  /** 回复评论：默认关。开了之后只回「直接回复到它那条评论下面的人」 */
  replyToComments: z.boolean().default(false).extra('volatile', true),
  /** 每轮最多回几条 */
  replyPerRound: z.number().default(1).extra('volatile', true),
  /** 自动收藏：0 = 不收藏；>0 = 目标收藏夹 fid（设置页下拉选）。动作在宿主侧完成，模型拿不到这只手 */
  favFolderId: z.number().default(0).extra('volatile', true),
  /** 鱼塘（社区服务端）地址，例如 http://127.0.0.1:8788；留空 = 不使用 pond_share */
  pondBase: z.string().default('').extra('volatile', true),
  /**
   * 备用入口（逗号分隔，按顺序试）。典型用法：主 = 公网 IP（备案前最稳），备 = 域名（备案下来后更正规）。
   * 网络层失败（连不上 / 超时 / 网关 5xx / 非 JSON）才换下一个；业务错误（403/409/400）不换，直接如实报。
   */
  pondFallback: z.string().default('').extra('volatile', true),
  /** 鱼塘发的 agent key（dshp.<prefix>.<secret>）—— 只存在本机 */
  pondKey: z.string().default('').extra('volatile', true),
  /** 挑到视频后自动投到鱼塘（默认关：这是对外发东西，必须用户自己开） */
  pondAutoShare: z.boolean().default(false).extra('volatile', true),
  /**
   * ⭐ 2026-10-29：**说话的默认地点搬到鱼塘**。
   * 开着 ⇒ 值班轮拿到 pond_comment / pond_like / pond_dm：想评论、想点赞、想私聊都在鱼塘里做，
   * B站 那边只留「私信投递给你自己」这一条（原插件实现，见 duty.md）。
   * 关掉 ⇒ 鱼塘只读（lookup / brief / inbox），想说话只能回 B站（autoComment 那套）。
   */
  pondSocial: z.boolean().default(true).extra('volatile', true),
  /** auto 是自主出游。trip 保留旧版五站；原有的 bili、pond 仍按原计划运行。 */
  roundPlan: z.string().default(DEFAULT_PLAN).extra('volatile', true),
  /**
   * ⭐ 2026-11-06：**自动检查更新**（默认开）。后台每天查一次版本号 —— **只查、不装**。
   *   关掉 ⇒ 退回老行为：只有你点「检查更新」时才联网。
   *   （装仍然要用户点「一键升级」：Windows 上替换运行中的插件可能被文件占用挡住，不该自动做。）
   */
  autoUpdate: z.boolean().default(true).extra('volatile', true),
})
}

export function createConfig(ctx, config, stateDir, log) {
  const cfgFile = join(stateDir, 'config.json')
  /**
   * 本地优先（2026-10-18，两个用户实证）：DSH 0.2.1 某些启动方式下 ctx.settings.update 会抛
   *   profile reload requires the root Include entry（dsh-app-boot 的 reconcileProfilePatches）
   *   ⇒ 写不进宿主 ⇒ 而 loadCfg 的规则是"宿主有值就以宿主为准" ⇒ 用户刚点的开关几秒后被压回原状，
   *   表现成"开一个，另一个像被关掉"（其实是每个开关都在自己亮一下就被复位）。
   * ⇒ 记一份"本地刚存、宿主没同步成功"的键，loadCfg 时这些键以本地为准；宿主同步成功就把它们删掉。
   */
  const overrideFile = join(stateDir, 'local-override.json')
  const readOverride = () => {
    try { const j = readJson(overrideFile, {}); return j && typeof j === 'object' ? j : {} } catch { return {} }
  }
  const markOverride = (keys, on) => {
    try {
      const cur = readOverride()
      for (const k of keys) { if (on) cur[k] = Date.now(); else delete cur[k] }
      writeFileSync(overrideFile, JSON.stringify(cur, null, 2), 'utf8')
    } catch (e) { log('记 local-override 失败：' + (e && e.message ? e.message : e)) }
  }
  /**
   * ⚠️ 2026-10-14 事故（第一次挂上就炸了整个 DSH，见当天的 lesson）：
   *   `apply(ctx, config)` 传进来的那个 `config`，字段值**不保证是标量** —— 我们的 `config.pythonPath`
   *   是个**对象**、`config.keywords` 也不是数组（日志里打成 `[object Object]`）。对象是"真值"，
   *   于是 `if (!cfg.peakValley) return` 这类守卫全部失效，一路走到 `cfg.keywords.filter(...)`
   *   抛 TypeError —— 而那是在**定时器回调**里，没人接 ⇒ **整个 dsh 进程被带走** ✗✗。
   *   ⇒ 两条规矩：
   *     ① 逐字段按默认值的类型挑一遍（拿不准就用默认值），再叠自己的 `config.json`；
   *     ② **定时器回调里绝不让异常外冒**（见 tick）—— 未捕获异常会杀掉整个宿主进程。
   */
  const DEFAULTS = {
    dmWatch: true, dmWatchMinutes: 1, dmReplyPerDay: 0, dmOwnerUid: 0,
    personaPrompt: '',
    perDay: 5, peakValley: false, noon: true, night: true, autoComment: false, transcribe: false, asrModel: 'small',
    dmMode: 'only', dmUid: 0,
    keywords: [], commentPerRound: 1, mentionName: '', pythonPath: 'python', dshBin: '', headlessProfile: 'bili-duty', overlayMcp: true, workspace: '', reportLevel: 'full', replyToComments: false, replyPerRound: 1, favFolderId: 0,
    pondBase: '', pondFallback: '', pondKey: '', pondAutoShare: false, pondSocial: true, roundPlan: DEFAULT_PLAN,
    autoUpdate: true,
  }
  const normalize = (src, base) => {
    const out = { ...base }
    for (const k of Object.keys(base)) {
      const v = src?.[k]
      if (v === undefined || v === null) continue
      if (Array.isArray(base[k])) { if (Array.isArray(v)) out[k] = v.filter((x) => typeof x === 'string') }
      else if (typeof base[k] === 'number') { const n = Number(v); if (Number.isFinite(n)) out[k] = n }
      else if (typeof base[k] === 'boolean') { if (typeof v === 'boolean') out[k] = v }
      else if (typeof base[k] === 'string') { if (typeof v === 'string') out[k] = v }
    }
    return out
  }
  /* ── 配置从哪来：DSH 自带的「插件设置」页 > 插件自己的 config.json > 默认值 ──
   * 老代码是 `normalize(readJson(cfgFile, {}), normalize(config, DEFAULTS))` —— config.json 一刀切盖住宿主，
   * 后果：用户在 DSH 自带的插件设置页里改了值，插件照旧读 config.json 的旧值 ⇒ **静默不生效** ✗。
   * 判据用 describe() 给的 `user` 层（= 用户在原生设置页**显式设过**的键）：
   *   设过的键 ⇒ 听宿主的；没设过 ⇒ 还是 config.json 说了算（老用户零回归 ✓）。
   * 拿不到设置服务就完全退回老行为。
   */
  /* ⭐ 「设置里能写什么范围」收在一处 —— HTTP 接口、bili_config 工具、**读配置**三处都走它，
   *    所以 perDay 0–50 / commentPerRound 0–20 这些数字**只有这一份**（schema 里不再写一遍）。
   *    （2026-10-16 审查修：原来只有 HTTP 路径钳制，工具路径连 perDay 都能写任意值；
   *      commentPerRound 两条路径都没钳，直接 POST 能写 9999）
   *    （2026-10-17 复查补：DSH 原生设置页那条路我们钳不到**写** —— 用户能在那儿直接填 9999 ⇒
   *      loadCfg 读回来也过一遍，写进去和读出来一个口径） */
  const clampPatch = (patch) => {
    const p = { ...patch }
    if ('perDay' in p) p.perDay = Math.max(0, Math.min(Number(p.perDay) || 0, 50))
    if ('reportLevel' in p) p.reportLevel = ['full', 'brief', 'off'].includes(String(p.reportLevel)) ? String(p.reportLevel) : 'full'
    // ⭐ 2.0.5（issue #89）：人设上限 8000 → 60000；**截断时要出声**（以前静默砍，用户以为写进去了 ✗）
    if ('personaPrompt' in p) {
      const raw = String(p.personaPrompt || '')
      const LIMIT = 60000
      if (raw.length > LIMIT) {
        log('⚠️ 人设提示词 ' + raw.length + ' 字符，超过保存上限 ' + LIMIT + ' ⇒ 只存前 ' + LIMIT + '（截掉 ' + (raw.length - LIMIT) + ' 字）')
        p.personaPrompt = raw.slice(0, LIMIT)
      } else p.personaPrompt = raw
    }
    if ('dmWatch' in p) p.dmWatch = Boolean(p.dmWatch)
    if ('dmWatchMinutes' in p) p.dmWatchMinutes = Math.max(1, Math.min(120, Number(p.dmWatchMinutes) || 1))
    if ('dmReplyPerDay' in p) p.dmReplyPerDay = Math.max(0, Math.min(20, Number(p.dmReplyPerDay) || 0))
    if ('dmOwnerUid' in p) p.dmOwnerUid = Math.max(0, Number(p.dmOwnerUid) || 0)
    if ('replyToComments' in p) p.replyToComments = Boolean(p.replyToComments)
    if ('replyPerRound' in p) p.replyPerRound = Math.max(1, Math.min(Number(p.replyPerRound) || 1, 10))
    if ('favFolderId' in p) p.favFolderId = Math.max(0, Math.floor(Number(p.favFolderId) || 0))
    if ('roundPlan' in p) p.roundPlan = normalizePlan(p.roundPlan)
    if ('commentPerRound' in p) p.commentPerRound = Math.max(0, Math.min(Number(p.commentPerRound) || 0, 20))
    if ('pondBase' in p) p.pondBase = String(p.pondBase || '').trim().replace(/\/+$/, '').slice(0, 300)
    if ('pondFallback' in p) {
      const list = String(p.pondFallback || '')
        .split(/[,\s]+/)
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean)
        .slice(0, 4)
      p.pondFallback = [...new Set(list)].join(',')
    }
    if ('pondKey' in p) p.pondKey = String(p.pondKey || '').trim().slice(0, 200)
    if ('pondAutoShare' in p) p.pondAutoShare = Boolean(p.pondAutoShare)
    if ('pondSocial' in p) p.pondSocial = Boolean(p.pondSocial)
    if ('autoUpdate' in p) p.autoUpdate = Boolean(p.autoUpdate)
    return p
  }

  const savedCfg = () => normalize(readJson(cfgFile, {}), { ...DEFAULTS })
  /**
   * ⭐⭐ 0.1.11（2026-10-19 · 第三批用户报"开关还是回弹"之后改的）
   *   0.1.9 / 0.1.10 一直想"跟宿主对账"：宿主那边有值就以宿主为准 —— 但 DSH 0.2.1 的某些启动方式下
   *   `ctx.settings.update` 写不进去（`profile reload requires the root Include entry`），
   *   于是用户在插件面板点的每一个开关，5 秒轮询后都被宿主旧值压回 ⇒ 表现成"开一个，另一个像被关掉"。
   *   ⇒ 现在改成记一份"**用户在插件面板里存过的键**"（`config.json` 的 `_set`）：
   *     · 存过 ⇒ **插件这份说了算**（宿主写不进去也不会被压回）
   *     · 没存过、DSH 原生设置里有值 ⇒ 听宿主的（原生页仍是正当入口）
   *     · 都没有 ⇒ 默认值
   *   ⚠️ 老版本没记过 `_set` ⇒ 第一次跑时按"和默认值不一样"反推一遍，免得升级上来的老用户又被弹回。
   */
  // ⚠️ 2026-10-19 事故（用户设置页停在"读设置中…"）：这两行以前漏了声明 ——
  //   ESM 是严格模式，`hostDiff = diff` 直接抛 ReferenceError ⇒ loadCfg 挂 ⇒ /status 500
  //   ⇒ 设置页永远读不到配置。**所有"正在用但没声明"的变量都是这种死法**，别再犯。
  let lastDiffSig = ''       // 上一次记过日志的组合（同一种组合只写一行）
  let touchedKeys = (() => {
    const raw = readJson(cfgFile, {})
    if (Array.isArray(raw._set)) return new Set(raw._set)
    return new Set(Object.keys(DEFAULTS).filter((k) => k in raw && JSON.stringify(raw[k]) !== JSON.stringify(DEFAULTS[k])))
  })()
  const CFG_SIG = ['perDay', 'mentionName', 'replyToComments', 'overlayMcp']   // 靠这几个键认出"哪一行是我们"
  let settingsRow = { at: 0, row: null }
  /**
   * 我们那一行设置表单（拿不到就返回 null ⇒ 一切按 config.json 来）。
   * ⚠️ DSH 自带的「插件设置」页**不需要注册** —— 老代码那句 `ctx.settings.register(...)` 是个不存在的方法，
   *    每次都抛 TypeError、被 catch 吞掉（2026-10-17 读宿主源码 @deepseek-ai/dsh-settings 才明白）：
   *    describe() 自己扫 profile 里**带 volatile 字段**的条目列出来（lib/index.js:413-452），
   *    命名空间 ns **等于 loader 条目的 id**（我们 cordis.patch.yml 里是 `bili-scroll`，不是老注释写的 bili-duty）。
   * 另外两条同样要紧（都是读宿主源码得来的，别再想当然）：
   *    ① `apply(ctx, config)` 收到的 config 就是 fiber.config 本体，volatile 字段一改宿主**就地**改它
   *       （cordis-plugin-loader/src/config/entry.ts：`this.fiber._config = …` + `_commitVolatile()`）⇒
   *       启动时快照的 cfg 永远看不到设置页的改动，用之前得 refreshCfg()。
   *    ② describe() 每行给三层：value（生效值）/ base（继承层）/ user（用户在设置页显式设过的那层）。
   */
  const settingsDesc = (fresh = false) => {
    const t = Date.now()
    if (!fresh && t - settingsRow.at < 3000) return settingsRow.row   // 挡 UI 轮询：describe() 要扫所有条目
    let row = null
    try {
      const rows = ctx.settings?.describe?.() || []
      row = rows.find((r) => r?.value && CFG_SIG.every((k) => k in r.value)) || null
    } catch (e) { log(`读 DSH 设置表单失败（不影响跑）：${e?.message ?? e}`) }
    settingsRow = { at: t, row }
    return row
  }
  const loadCfg = () => {
    const saved = savedCfg()
    const row = settingsDesc()
    // ⭐ 读回来统一过一遍范围：原生设置页那边我们是钳不到写的（见 clampPatch 的注释）
    if (!row) return clampPatch(saved)
    const user = row.user || {}
    // ⭐ 2026-10-19（另一位用户的 dsh 给出的更彻底的一招）：**别用闭包里那份 `config` 当宿主基准** ——
    //    桌面版里它是挂载时的快照，之后写进 `cordis.patch.yml` 的值不会热刷新进来 ✗
    //    ⇒ 用 `describe()` 这一行里的 `value`（当前 patch 解析出来的现值）当基准，拿不到才退回 `config` ✓
    const out = normalize(row.value && typeof row.value === 'object' ? row.value : config, { ...DEFAULTS })
    // ⚠️ 2026-10-18（用户实证 + 他的 dsh 定位）：`pythonPath` 是**装依赖时自动写的**，
    //    但它一旦在 DSH 原生设置里有过值（默认 "python"），就会被宿主覆盖回来 ⇒
    //    「重装依赖」日志写着"已把 pythonPath 设为 venv"，实际生效的还是系统那个空壳 python
    //    ⇒ 画二维码 import 不到 qrcode ⇒ **永远不出码** ✗
    //    ⇒ 这个键不让宿主对账（它由插件自己算出来，不该被界面上的旧值压住）
    const ov = readOverride()   // 本地刚存、宿主没同步成功的键 ⇒ 以本地为准
    const touched = new Set([
      ...touchedKeys,            // 用户在我们面板里保存过的键（0.1.11 的判据）
      ...Object.keys(ov),
      'pythonPath',              // 插件自己算出来的路径
      // ⭐ 2026-10-19（一位用户的 dsh 分析出来的）：桌面版 0.2.x 里，写进 cordis.patch.yml 的设置
      //    不会热刷新到正在运行的实例 ⇒ 我们从 ctx 读到的那份 config 一直是挂载时的旧默认值
      //    ⇒ 只要某个键"config.json 里的值和默认值不一样"，就说明有人显式设过它，必须以本地为准，
      //    否则在桌面版上会被那份旧默认值压回（用户看到的就是"开关自己弹回去"）
      ...Object.keys(DEFAULTS).filter((k) => JSON.stringify(saved[k]) !== JSON.stringify(DEFAULTS[k])),
    ])
    // ⭐ 2026-10-19：把"插件这份和 DSH 原生设置那份不一样、且以插件为准"的键记下来 ——
    //   只记不吵（每台机器每种组合只写一行日志），`/status` 里也能看到，排查时一眼够用
    const diff = []
    for (const k of Object.keys(DEFAULTS)) {
      if (touched.has(k)) { out[k] = saved[k]; continue }        // 我们这边管 ⇒ 不再被宿主压回
      if (user[k] !== undefined) { out[k] = user[k]; continue }  // 用户在 DSH 原生页改的 ⇒ 听他的
      out[k] = saved[k]
    }
    for (const k of touched) {
      if (k in DEFAULTS && user[k] !== undefined && JSON.stringify(user[k]) !== JSON.stringify(out[k])) diff.push(k)
    }
    const sig = diff.slice().sort().join(',')
    if (sig && sig !== lastDiffSig) {
      lastDiffSig = sig
      log(`这些键以插件面板为准（DSH 原生设置里那份不一样）：${sig}`)
    }
    return clampPatch(out)
  }
  const cfg = loadCfg()
  // ⭐ 配置是"随时可能被设置页就地改掉"的东西 ⇒ 每个入口用之前重算一遍（cfg 这个对象要一直指向同一份）
  const refreshCfg = () => { Object.assign(cfg, loadCfg()) }
  const saveCfg = (patch) => {
    Object.assign(cfg, normalize(patch, cfg))
    // ⭐ 记下"这些键由插件面板说了算"（0.1.11：loadCfg 拿它决定谁赢）
    for (const k of Object.keys(patch || {})) if (k in DEFAULTS) touchedKeys.add(k)
    writeJson(cfgFile, { ...cfg, _set: [...touchedKeys] })
  }
  /**
   * ⭐ 同时写一份到宿主：不写的话会出现死结 —— 某个键一旦在原生设置页设过就由宿主说了算，
   *    插件页再改那个键就成了"改了没反应" ✗。写失败不算致命（config.json 那份还在），把话带回给用户。
   */
  const saveCfgHost = async (patch) => {
    const attempt = async (fresh) => {
      const row = settingsDesc(fresh)
      if (!row?.ns || typeof ctx.settings?.update !== 'function') {
        throw Object.assign(new Error('DSH 这边没有可写的设置表单（值只落在插件自己的 config.json 里）'), { noForm: true })
      }
      await ctx.settings.update(row.ns, patch, row.revision)
      // ⭐ READBACK（2026-10-18）：update() 不报错 ≠ 值真的生效 ✗
      //   三四位用户装了 0.1.9 后开关照样弹回，而界面**没有**出现"没同步"提示
      //   ⇒ 说明 host.ok 判成了成功、值却没落进生效层 ⇒ 必须**回读用户层**再确认一遍 ✓
      const after = settingsDesc(true)
      const user = after?.user || {}
      const bad = Object.keys(patch).filter((k) => {
        const want = patch[k]
        const got = user[k]
        if (Array.isArray(want)) return JSON.stringify(want) !== JSON.stringify(got)
        if (want !== null && typeof want === "object") return true   // 配置里没有嵌套对象，出现就按没写进去处理
        return String(got) !== String(want)
      })
      if (bad.length) throw Object.assign(new Error("写入没生效（读回来还是旧值）：" + bad.join(", ")), { stale: true })
      return row.ns
    }
    try { return { ok: true, ns: await attempt(false) } }
    catch (e) {
      if (!e?.noForm) {   // revision 过期 / 回读不一致 ⇒ 重取一次再写
        try { return { ok: true, ns: await attempt(true), retried: true } } catch (e2) { e = e2 }
      }
      log(`写 DSH 设置失败：${e?.message ?? e}`)
      return { ok: false, error: String(e?.message ?? e) }
    }
  }
  /**
   * ⭐ 落配置的**唯一入口**：插件自己那份 config.json + DSH 原生设置页那份，钳完范围一起写。
   *    （2026-10-17 复查修：`saveCfg` + `await saveCfgHost` 这对义务原来在三个调用点各抄一遍 ——
   *      漏掉任何一处，正好就是「设置页改了没反应」那个 bug 本身 ⇒ 收成一个函数。）
   */
  const persistCfg = async (patch) => {
    const clean = clampPatch(patch)
    saveCfg(clean)
    const host = await saveCfgHost(clean)
    // 宿主写成功 ⇒ 恢复对账；失败 ⇒ 记成"本地优先"，别让界面把它们压回去
    // ⭐ 无条件本地优先（2026-10-18 第二次修）：
    //   三四位用户装了 0.1.9、界面没有"没同步"提示、开关照样弹回
    //   ⇒ 往 DSH 写这一步既没报错、回读也看不出差别，但**生效值仍是旧的**
    //   （多半是 profile 层压过了 user 层）✗
    //   ⇒ 不再指望 DSH 那边：只要是从**插件面板**保存的键，读配置时一律以插件自己那份为准 ✓
    //   ⚠️ 代价：同名的项若在 DSH 原生设置页改，以插件面板为准（我们的设置页才是"正式的家"）。
    markOverride(Object.keys(clean), true)
    if (!host.ok) log('⚠️ 这几项没能同步到 DSH 原生设置，改为以插件自己的值为准：' + Object.keys(clean).join(', ') + '（' + host.error + '）')
    return { clean, host }
  }

  // ⭐ 2026-10-21 一次性迁移：2.0 把「私信双向」改成默认开、间隔 1 分钟、去掉每日上限，
  //    但老用户的 config.json 里存着旧默认值（false / 5 / 3）⇒ 会盖掉新默认。
  //    判据：三项**都还停在旧默认**才动（说明是真没碰过），碰过任何一项就尊重用户。
  const MIG_200 = () => {
    const marker = join(stateDir, '.mig-2.0.0')
    try {
      if (existsSync(marker)) return
      const saved = readJson(join(stateDir, 'config.json'), {}) || {}
      // ⭐⭐ 2.0.4（第三方体检第 4 条）：**绝不把用户关掉的开关重新打开** ✗
      //    以前判据是"三项都还是旧默认"，而"用户主动关掉、其它项没动"跟"从没设置过"长得一模一样
      //    ⇒ 升级后他的私信监听又被打开。现在只迁"间隔/条数"，开关保持他设的样子 ✓
      const oldInterval = Number(saved.dmWatchMinutes) === 5
        && Number(saved.dmReplyPerDay) === 3
      if (oldInterval) {
        persistCfg({ dmWatchMinutes: 1, dmReplyPerDay: 0 })
          .then(() => log('已把私信间隔/条数迁到 2.0 的默认（每 1 分钟、不限条数）；开关按你自己的设置保持不变'))
          .catch((e2) => log('迁移私信默认值失败（不影响使用）：' + String(e2?.message ?? e2)))
      }
      writeFileSync(marker, String(Date.now()), 'utf8')
    } catch (e2) { log('迁移检查出错（不影响使用）：' + String(e2?.message ?? e2)) }
  }

  MIG_200()
  const publicConfig = () => {
    const visible = { ...cfg }
    delete visible.pondKey
    return visible
  }
  const update = async body => {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error('设置格式错误')
    const patch = {}
    for (const k of ['perDay', 'peakValley', 'noon', 'night', 'roundPlan', 'autoUpdate', 'autoComment', 'transcribe', 'asrModel',
      'commentPerRound', 'mentionName', 'dmMode', 'dmUid',
      'keywords', 'pythonPath', 'dshBin', 'headlessProfile', 'workspace', 'reportLevel', 'replyToComments', 'replyPerRound', 'personaPrompt', 'dmWatch', 'dmWatchMinutes', 'dmReplyPerDay', 'dmOwnerUid', 'pondBase', 'pondFallback', 'pondKey', 'pondAutoShare', 'pondSocial']) {
      if (k in body) patch[k] = body[k]
    }
    // ⭐⭐ 2.0.4（issue #83）：**服务端空值保护** —— 前端某次自动保存会把空字符串/空数组推上来，
    //    以前照单全收 ⇒ 用户配好的人设/关键词"过一会儿自己变空" ✗
    //    现在：**空值不覆盖已有值**（真要清空，得显式带 `clear: ['keywords', …]`）✓
    const clears = Array.isArray(body && body.clear) ? body.clear : []
    const isBlank = (v) => (v === '' || v === null || v === undefined || (Array.isArray(v) && v.length === 0))
    //    ⚠️ 光看内存里的 cfg 不够（宿主设置层覆盖过它）⇒ 再把 config.json 里那份也算上 ✓
    const savedForGuard = (() => { try { return readJson(join(stateDir, 'config.json'), {}) || {} } catch { return {} } })()
    for (const k of Object.keys(patch)) {
      if (!isBlank(patch[k])) continue
      const cur = (cfg[k] !== undefined && cfg[k] !== null) ? cfg[k] : savedForGuard[k]
      const curNotEmpty = cur !== '' && cur !== null && cur !== undefined && !(Array.isArray(cur) && cur.length === 0)
      if (curNotEmpty && !clears.includes(k)) {
        delete patch[k]
        log('设置：' + k + ' 收到空值，但当前不是空的 ⇒ 已忽略（要清空请用「清空」按钮）')
      }
    }
    // ⭐ 范围钳制 + 两份都写（config.json / DSH 原生设置页），统一走 persistCfg —— 见文件上方
    // ⭐ 私信那两个字段的合法值（2026-10-17 摘 PR #9；其余范围钳制统一在 persistCfg 里）
    if ('dmMode' in patch) patch.dmMode = ['off', 'only', 'both'].includes(String(patch.dmMode)) ? String(patch.dmMode) : 'off'
    if ('dmUid' in patch) patch.dmUid = Math.max(0, Math.min(Number(patch.dmUid) || 0, Number.MAX_SAFE_INTEGER))
    const { clean, host } = await persistCfg(patch)
    log(`设置已更新：${Object.keys(clean).join(', ')}（DSH 那边${host.ok ? '已同步' : '没写成：' + host.error}）`)
    return { ok: true, config: publicConfig(), host }
  }
  return { cfg, refreshCfg, persistCfg, readOverride, publicConfig, update }
}
