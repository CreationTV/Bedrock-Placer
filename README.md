# Bedrock Placer · 放置器

<p align="center"><img src="preview.png" alt="放置器的铜制外壳与正面方形出口" width="192"></p>

给 Minecraft 基岩版添加一个有九格库存的红石方块。每次通电，放置器会从装有可用方块的槽位中随机选一格，在出口前放下一块。可以用漏斗补货，也可以用中继器强充能。

A nine-slot block placer for Minecraft Bedrock. Each redstone pulse places one supported block in front of the outlet. Supports all six directions, hopper transfers and block-specific placement sounds.

**[下载 Placer 1.1.0](https://github.com/CreationTV/Bedrock-Placer/releases/download/v1.1.0/Placer-1.1.0.mcaddon)** · [版本记录](https://github.com/CreationTV/Bedrock-Placer/releases) · [272 种支持方块](SUPPORTED_BLOCKS.txt) · [MIT 许可证](LICENSE)

## 安装

目标版本为基岩版 **26.51**，在 Bedrock Dedicated Server **1.26.51.1** 上测试。其他版本尚未验证。

1. 备份世界或新建测试世界。下载上面的 `.mcaddon`，用 Minecraft 打开。
2. 在世界设置中启用放置器的行为包和资源包。
3. 在实验选项中开启 **即将推出的创作者功能**（Upcoming Creator Features）。不需要启用 Beta API。

专用服务器可将 `.mcaddon` 当作 ZIP 解压，把 `Placer_BP` 放入 `behavior_packs`，把 `Placer_RP` 放入 `resource_packs`。在目标世界的两个包清单中分别追加下表对应项，保留原有条目。世界需已开启上述实验选项。

| 世界包清单 | `pack_id` | `version` |
| --- | --- | --- |
| `world_behavior_packs.json` | `8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d01` | `[1,1,0]` |
| `world_resource_packs.json` | `8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d05` | `[1,1,0]` |

## 合成与使用

在创造模式的「物品」分类中取出放置器，或执行 `/give @s mineblyat:placer 1`。工作台按下图摆放可合成 1 个放置器。

| 左 | 中 | 右 |
| :---: | :---: | :---: |
| 铜锭 | 铜锭 | 铜锭 |
| 红石粉 | 发射器 | 红石粉 |
| 铜锭 | 铜锭 | 铜锭 |

先用圆石试一下。让方形出口对准空气，在九格库存里放入圆石，接上按钮并按一次。移走生成的圆石，等信号归零后再按，便可放置下一块。

- **红石**　信号从 0 变为正数时排队一次，脚本收到信号后延迟 4 游戏刻执行。持续通电不会连发，等待执行期间的额外脉冲会被忽略。中继器指向放置器时可以强充能并点亮侧边红石粉。
- **放置**　从有效槽位等概率抽选。前方被方块、玩家或生物挡住时不消耗物品。原木等柱状方块会按出口轴向调整。
- **声音**　成功放置并扣物后，从目标格中心播放对应的原版放置声。声音事件和音高范围参考 [Mojang 的原版声音表](https://github.com/Mojang/bedrock-samples/blob/v1.26.50.4/resource_pack/sounds.json)，音频由客户端提供。
- **漏斗**　上方朝下或侧面朝内的漏斗可以补货，下方漏斗可以抽取。每 8 游戏刻检查一次，每个漏斗每次最多转移 1 件。充能的漏斗会锁定。

### 已知限制

仅处理[清单](SUPPORTED_BLOCKS.txt)中的方块。暂不支持台阶、门、床、装有物品的潜影盒等特殊方块。比较器暂时无法读取库存，漏斗矿车和投掷器直接注入尚未适配。高频电路中，搬运时序与原版漏斗可能有差异。

## 从源码构建

需要 Node.js 22 或更高版本和 npm。依赖版本记录在 `package-lock.json`。

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run verify
```

安装包输出到 `dist/Placer.mcaddon`。行为包与资源包分别输出到 `dist/Placer_BP` 和 `dist/Placer_RP`。

| 路径 | 内容 |
| --- | --- |
| [src/](src/) | 放置逻辑、方向、方块清单、红石、漏斗和音效 |
| [packs/](packs/) | 方块、物品、配方、模型、像素材质和中英文文本 |
| [tests/](tests/) | 放置、红石、漏斗、方向、声音与方块注册表测试 |
| [scripts/](scripts/) | 构建、校验和素材生成工具。修改贴图生成器后运行 `npm run assets` |

## 许可证

项目代码和原创素材采用 [MIT 许可证](LICENSE)。本项目是独立开发的 Minecraft 附加包，与 Mojang 或 Microsoft 没有隶属关系。
