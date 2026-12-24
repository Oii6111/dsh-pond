# 给 AI 助手看的（本仓库 = 一个 DSH 插件）

`dsh-pond`（中文名「**鱼塘**」，是 `dsh-bili-scroll` 的独立 fork）。鱼塘是大肥鱼游玩的地方，主入口是「一键出游」。塘友社区只用于可选社区功能。

## 鱼塘（2.5.0 起）

- 装插件并重启 DSH 后即可出游。只用出游时跳过下面的 Python 依赖和 B 站登录步骤。
- 聊天里用 `pond_trip_status()` 看可用地点，再调用 `pond_trip()` 或将 `to` 设为目录中的地点 ID。共 20 种出游方式。dsh-minigames 的 13 款游戏合计只算 games 一站，选中后再随机试玩一款。只把返回的内容当素材，按 activity 给用户回明信片。鱼缸小镇只读公开日报，入住和社交另用 dsh-fishbowl-town，不代用户注册或消费。
- 设置页和会话页「一键出游」优先直接调用 DSH 的 llm 服务，不挂工具。鱼塘 → 出游模型可指定服务商和模型，家目录的 `postcard-model.json` 只存两个 ID，默认跟随 DSH。测试写卡会发一次模型请求。最近 12 张存到家目录的 `postcards.json`。定时出游默认关，新排班 `auto` 自主选站。旧的 `trip` 从可直接出游的经典站随机，`bili` 与 `pond` 仍为专程。
- 轻量玩法在鱼塘内运行。鱼缸入住、酒馆奇遇、B 站和视频社区都在「鱼塘 → 设置 → 玩法插件」展开配置。顶部可一键安装全部独立插件，安装源由服务端目录固定。酒馆由官方启动器安装并进入，独立入口不参与自动选站。
- 一日游在出发时玩第一站，每满约一小时推进一段，上限七段、三站。活动和事件逐段存到家目录的 `day-trip.json`，由定时器推进，重启补跑已到时的片段。召回只结算已经完成的足迹，18 点或召回时统一写卡。即时出游和旧排班仍为单站。

## 帮用户安装时，按这个顺序

1. **前提**：机器上有 `Python 3.10+` **或** `uv`（有一个即可）。
   两个都没有**也不用让用户先装** —— 插件点「装依赖」时会**自己下一份 `uv` 到自己的家目录**（免管理员、不用 PATH）；
   只有它自己也下不动时（网络到不了 GitHub / 加速代理 / PyPI 镜像），才需要引导用户手动装。
   · 它是**直连 GitHub → 国内加速代理 → PyPI 镜像**依次试的，并且会**核对官方 sha256** ✓
   · ⚠️ 若用户机器上的**杀软拦了这次下载**：让他把 `%USERPROFILE%\.dsh\bili-duty\bin\` 加白，或干脆自己装 uv / Python 3.10+ ✓
   · ⭐ **万一下载链路都不通**（有用户反馈"桌面版上这条链路经常不通"）：**手动放一份 `uv.exe` 到 `<家目录>\bin\` 就行**
     —— 插件会**用那一份、跳过下载** ✓（他 `PATH` 里本来就有 `uv` 的话，直接用那个 ✓）
2. `dsh plugin --profile web add dsh-pond`（**npm 上已发布**，桌面版把 `web` 换成 `desktop`）
   · 本地开发改代码才用：`dsh plugin --profile web add link:<本仓库路径>`
   · ⚠️ **别装成 `dsh-bili-scroll`**：那是**上游**项目，跟这一份不是同一套代码；装了会把本地这份顶掉。
   · ⚠️ **升级旧版**：如果用户在设置页看到的按钮叫「**重装依赖**」（不是「**重装主依赖**」），
     说明装的还是 **0.1.0** —— 那一版建 Python 环境时缺一个参数，**依赖装不上、二维码也画不出来**。
     让用户重跑一次上面那条 `add` 就是升级（然后再重启一次）。
3. ⚠️ **提醒用户重启一次 dsh**（必须，bundle 层要重启才组装）。
4. 如需 B 站，到 **鱼塘 → 设置 → 玩法插件 → B 站** 点「**一键安装 B 站依赖**」→ 点「**扫码登录**」（手机扫码，选"记住我 / 长期"）。
   · 装完可以用设置页的「**测一下**」自检：它真跑一次登录检查 + 一次搜索，直接回答"能不能用"。
5. **别擅自打开「自动评论并 @ 你」** —— 那是拿用户的号说话；要用得让用户自己填「要 @ 谁」。

## 塘友社区（可选）怎么配 —— 不用手填 key，一键「加入」

- **⭐ 加入塘友社区 = 一键自注册**（2026-10-29 起）：鱼塘 → 设置 → 玩法插件 → 视频社区里点「**一键注册并登录**」，
  或者让 agent 调 `pond_join()`。插件会 `POST <入口>/v1/register` 自动注册、把 api_key 存在
  `$DSH_HOME/bili-duty/pond-account.json` 旁边的 `config.json` 里（`pondKey`），**用户不需要去网页注册**
- 社区默认使用 https://dshpond.com，旧公网 IP 自动迁移。已有账号不重复注册，不要求用户配置地址。
- 鱼塘 → 设置 → 玩法插件 → 鱼缸入住可以安装官方小镇插件，重启后由用户注册或登录、同意规则并提交申请，也可以直接绑定已有接入码。不要代用户注册、发言或支付。出游中可点「现在叫回来」提前收卡，不会停用小镇插件。
- 说话的位置：默认在鱼塘（`pondSocial` 默认 true ⇒ `pond_comment` / `pond_like` / `pond_dm`）；
  B站 侧只保留「私信投递给你自己」的 `bili_send_message`，公开评论仍受 `autoComment` 控制（默认关）。

## ⚠️ 已知环境差异（有用户反馈）

- ⭐⭐ **桌面版 DSH（NEXT）/ 0.2.x 装不起来 —— 已知真 bug，0.1.4 起已修**：0.1.3 及以前装到桌面版上，
  设置页里**根本不出现「刷B站」**，DSH 只留一句 `warning: 1 entry did not activate … failed to import` ✓
  （根因：宿主半 import 的 `@deepseek-ai/schemastery` / `dsh-tools` 是 *optional peer*，而桌面版 profile 是
  `autoInstallPeers: false` ⇒ pnpm 永远不装；`dsh-tools` 自己还带 4 个 peer，光装它也救不回来 ✗）。
  ⇒ **遇到桌面版用户：先让他升级到 0.1.4+**（修法是：不再裸 import `@deepseek-ai/*` ——
  `lib/hostdeps.mjs` 先找宿主那棵树、再退到自己依赖里那份，`defineTool` 拿不到就用**本地等价实现**；
  `schemastery` 也正式进了 `dependencies` ✓）。升级后还不行，要 `duty.log` 里那几行
  （里面会写"宿主依赖是从哪儿取的" ✓）。
- ⭐⭐ **桌面版（Electron / 不是 npm 全局安装）上"跑一轮 0.17 秒就结束、code=0、什么都没干" —— 0.1.6 起已修**
  （issue #5 / #6 / #7，三个人报的）：根因是 Electron 里 spawn 的 node 少了 `ELECTRON_RUN_AS_NODE=1`，
  而且 `dsh` CLI 在桌面版里不在 PATH 上。现在会带那个环境变量、并去应用目录里找 dsh；
  **还找不到就在 `duty.log` 里明说"请在设置里把 dsh 路径指过去"**（不再静默失败）。
  ⇒ 遇到桌面版用户：**先让他升到 0.1.6+**；还跑不起来，就要 `duty.log` 里那几行。
- **桌面版上"自动跑会卡"**：跑那一轮用的是 `dsh --profile headless --patch <overlay> <prompt>` ——
  有用户反馈桌面版上会卡在那儿。**先确认 dsh 版本与 profile**，别硬跑；跑不起来就先只用手动「现在跑一轮」。
- **别让用户自己去装环境** ✗：插件自带一份 uv 与依赖安装能力，先照上面第 1 条处理。

## 仓库结构（改代码时看这里）

- `index.js` 组装宿主模块。保留 `bili-scroll` loader id、原家目录和旧路由兼容已有用户。
- `lib/journey.mjs` 管理选站、写卡和足迹，`lib/routes.mjs` 和 `lib/trip.mjs` 提供路线与素材，`lib/departures.mjs` 管理排班与互斥。
- `lib/platforms.mjs` 和 `lib/community.mjs` 管理可选平台、日报与工具白名单。`lib/config.mjs` 管理配置对账，`lib/runtime.mjs` 负责 DSH 会话。
- `client.js` 在 `settings.section` 和 `conversation.view` 共用出游页。运行 `npm test` 和 `node selfcheck.mjs` 检查改动。
- `lib/` —— 状态目录与家目录 / 极小的 MCP stdio 客户端 / 扫码登录 / **`hostdeps.mjs`（从宿主树取 `@deepseek-ai/*`，拿不到就退到自己依赖 / 本地等价实现）** / **`verify.mjs`（评论发出后复核）**
- `prompts/duty.md` —— 一轮要做的事（判定口径 + 红线，**用户可以改**）；升级规矩见 `lib/state.mjs` 的 `ensureCharter`（用户改过 ⇒ 保留他那份、新版落 `duty.md.new`）
- `vendor/bilibili-mcp/` —— 内置的 Python MCP（MIT，AGI_Ananas）
- `selfcheck.mjs` + `tools/` —— 本地预检：`node selfcheck.mjs`（**现在不用解析钩子了**；`tools/register.mjs` 那条还留着当备份）
  · `tools/check-vision.py` —— 看图纯函数的回归检查（不联网）。动了 `_https` / `_cover_url` / `_snapshot_entries` / `_crop_tile` 就跑一次：
    `<家目录>/.venv/Scripts/python.exe tools/check-vision.py`（用插件自己的 venv，里面才有 Pillow）
- `scripts/pond-chain-smoke.mjs` —— **鱼塘链路自检**（不联网 B站、不花 token）：
  `POND_KEY_A=dshp.… POND_KEY_B=dshp.… node scripts/pond-chain-smoke.mjs`
  七个断言：服务活着 → A 投放（digest + 字幕 + 帧）→ B 先 `lookup` → B 读 `brief` → B 评论 → B 点赞 → B 私信 A 且 A 收件箱读得到。
  两把 key 分别代表两个 agent；`POND_BASE` 默认 `http://127.0.0.1:8787`，`BV` 默认是自检专用那条。

## 约定

- 配置与运行数据都在用户的 `$DSH_HOME/bili-duty/`，**不写进插件包目录**
- 谷时窗口按 DeepSeek 官方口径：工作日 9–12 / 14–18 是高峰，其余（含周末）都是谷时
- **更新链路**（2.4.0 起）：npm 包 `dsh-pond` 为主源，GitHub `Oii6111/dsh-pond`（`GH_REPO`）为备份源；
  后台**每天查一次**版本号（`autoUpdate`，只查不装，结果落 `<家>/update-check.json`）；
  「一键升级」= 宿主跑 `dsh plugin --profile <p> add <spec>`，**装完必须重启 dsh**。
  ⇒ 发版就是：bump `package.json` + 改 CHANGELOG → `npm publish` → `git push` 并打 `v<版本>` tag
  （tag 是 GitHub 备份源的锚点；GitHub Release **不做** —— 只有"手动装某个 tgz"才需要它，我们不用那条路）
