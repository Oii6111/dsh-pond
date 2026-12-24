# 第三方代码与署名说明

本仓库（`dsh-pond` / 刷B站）以 **MIT** 协议发布，正文见仓库根目录的 `LICENSE`。

## 上游项目（本项目是它的 fork）

- 项目：**dsh-bili-scroll**（<https://github.com/c1overzz/dsh-bili-scroll>）
- 许可证：**MIT**，Copyright (c) 2026 c1overzz
- 说明：`dsh-pond` 从该仓库分叉而来，包名、更新源、发布渠道均已独立；
  `LICENSE` 里**保留**了上游的版权行 —— MIT 要求保留，删掉不合规。

## 内含第三方代码

- 目录：`vendor/bilibili-mcp/`
- 项目：**bilibili-mcp**
- 许可证：**MIT**，Copyright (c) 2026 AGI_Ananas
- 完整许可见该目录下的 `LICENSE`

## 出游素材

- 「诗里漫游」选自 [chinese-poetry 全唐诗](https://github.com/chinese-poetry/chinese-poetry/blob/master/全唐诗/poet.tang.3000.json)，Copyright (c) 2016 JackeyGao，适用本包所附 [MIT 许可正文](LICENSE)。
- 「淘番」从 [bangumi-data](https://github.com/bangumi-data/bangumi-data) 提取中文片名、季度与条目编号，内置备选来自 2024 年 10 月。数据许可为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。
- 酒馆角色为原创，采用 [Character Card V2](https://github.com/malfoyslastname/character-card-spec-v2) 格式。菜名链接来自 [HowToCook](https://github.com/Anduin2017/HowToCook)，小镇新闻来自[鱼缸小镇公开日报](https://www.fishbowltown.com/town/paper/)。

## 关于版权署名

`LICENSE` 第一行写的是 `Copyright (c) 2026 c1overzz`（上游作者）。
如果你要基于本仓库做二次分发，保留这一行和 MIT 正文即可，不必另行取得授权（MIT 本身就允许改、再发、商用）。

---
*本文件只是说明，不构成额外限制。*

## dsh-minigames

The 13 game modules under lib/arcade/ are transpiled from the standalone TypeScript logic and engine modules in [lhh010/dsh-minigames](https://github.com/lhh010/dsh-minigames/tree/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games). Each file links to its source. Copyright (c) 2026, lhh010. Distributed under the [BSD 3-Clause license](lib/arcade/LICENSE). The automatic players in lib/arcade.mjs are part of dsh-pond.

## 鱼塘出游素材

- [鱼邮](https://github.com/Liyo-2/dsh-fish-travel) 的城市表和距离计算、[dsh-almanac](https://github.com/shuxidemosheng/dsh-almanac) 的抽签逻辑和传统签诗、[dsh-piggy](https://github.com/CLICGGER-TYPES/dsh-piggy) 的陪伴台词、[D3-Celestial](https://github.com/ofrohn/d3-celestial) 的亮星数据。摘取范围和许可见 [SOURCES.txt](lib/outings/SOURCES.txt)。
- 逛书店从 [Standard Ebooks](https://github.com/standardebooks) 获取公版英文小说开头。听冷笑话使用 [Official Joke API](https://github.com/15Dkatz/official_joke_api) 的编程笑话，离线时用中文改写片段。
- 逛美术馆用 [The Met Open Access](https://github.com/metmuseum/openaccess) 的馆藏记录。自然观察查询 [iNaturalist](https://github.com/inaturalist/iNaturalistAPI) 分类数据，赛车记录来自 [Jolpica F1](https://github.com/jolpica/jolpica-f1)。
- 电台目录来自 [Radio Browser](https://github.com/segler-alex/radiobrowser-api-rust)，创意展读取 [Show HN](https://github.com/HackerNews/API) 的标题。做头像生成 [DiceBear](https://github.com/dicebear/dicebear) Bottts 链接，打开链接后由该站生成头像。
