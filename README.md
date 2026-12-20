# More Functional block 1.3.0 · 放置器与破坏器

<p align="center">
  <img src="packs/Placer_RP/textures/items/placer_icon.png" alt="铜制放置器" width="96">
  <img src="packs/Placer_RP/textures/items/destroyer_icon.png" alt="带破碎齿的破坏器" width="96">
</p>

同一个基岩版附加包提供两台九格红石机器。放置器会在前方一格放置方块或种植作物，破坏器会开采前方一格，优先使用合适的工具，能徒手挖掘的方块也可以空仓开采。两台机器都支持六个朝向和漏斗自动装卸。

One Minecraft Bedrock add-on with two nine-slot machines. Each redstone pulse places or plants one block with the Placer, or mines one block with the Destroyer. The Destroyer uses the first suitable tool, falls back to bare hands where possible and plays the sound of the block that broke. Both support hopper input and extraction. In the Destroyer, a tool with Mending keeps its current durability on every successful use, even without XP.

**[下载 1.3.0](https://github.com/CreationTV/More-Functional-block/releases/tag/v1.3.0)** · [历史版本](https://github.com/CreationTV/More-Functional-block/releases) · [480 种投入物品](SUPPORTED_BLOCKS.txt) · [MIT 许可证](LICENSE)

## 安装

目标版本为基岩版 **26.51**，在 Bedrock Dedicated Server **1.26.51.1** 上测试。其他版本尚未验证。

1. 备份世界或新建测试世界。选择对应版本的 `.mcaddon`，用 Minecraft 打开。
2. 在世界设置中启用 **More Functional block** 的行为包和资源包。
3. 在实验选项中开启 **即将推出的创作者功能**（Upcoming Creator Features）。不需要启用 Beta API。

专用服务器可将 `.mcaddon` 当作 ZIP 解压，把 `Placer_BP` 放入 `behavior_packs`，把 `Placer_RP` 放入 `resource_packs`。在目标世界的两个包清单中分别追加下表对应项，保留原有条目。世界需已开启上述实验选项。

| 世界包清单 | `pack_id` | `version` |
| --- | --- | --- |
| `world_behavior_packs.json` | `8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d01` | `[1,3,0]` |
| `world_resource_packs.json` | `8f2f0f0c-6a31-4f5a-9b7e-0a6b2f5c1d05` | `[1,3,0]` |

这是原 Bedrock Placer 附加包的升级版。升级旧世界时沿用原包 UUID，替换两个包目录，并将两个清单里对应的版本改为 `[1,3,0]`。每个 UUID 只保留一条记录。资源包保留 `pbr` 能力声明。

## 合成与使用

在创造模式「物品」栏获取两台机器，也可以用 `/give @s mineblyat:placer 1` 和 `/give @s mineblyat:destroyer 1`。工作台上两种配方只差中心材料，每次合成一台。

| 左 | 中 | 右 |
| :---: | :---: | :---: |
| 铜锭 | 铜锭 | 铜锭 |
| 红石粉 | 放置器用下界石英，破坏器用铁镐 | 红石粉 |
| 铜锭 | 铜锭 | 铜锭 |

### 破坏器 Destroyer

让破碎齿朝向石头，把铁斧放在第一格、铁镐放在第二格，按一下侧面的按钮。石头会掉落圆石，只有铁镐消耗耐久。再放一块石头，取出铁镐重试，石头会留在原位，铁斧也不会掉耐久。

- 每次执行都从第一格开始检查。前面放非工具、类型不符或等级不足的工具，都会继续找下一格。有多把合适的工具时只使用第一把。
- **徒手挖掘**　空仓或没有合适工具时，破坏器会尝试徒手挖掘。泥土、沙子、原木都能采集，不会磨损其他工具。打破玻璃时会发出声音，和徒手打破一样没有掉落物。
- **工具要求**　原木优先用斧，泥土优先用锹，石头需要镐。铁矿石可用石镐或铜镐，钻石矿石至少用铁镐，黑曜石需要钻石镐或下界合金镐。空气、液体、基岩等目标不会触发挖掘。
- **破坏音效**　成功挖掘后，从目标格中心播放对应方块的原版破坏声。徒手挖掘和工具挖掘都能触发。目标未被破坏时没有破坏声。
- 按所选工具计算掉落，支持精准采集、时运和耐久附魔。物品从目标位置掉出。工具损坏后槽位腾空，下次触发会重新选工具。
- **经验修补**　破坏器使用带有经验修补的工具时，挖任何有效目标都不消耗耐久，无需经验球。已有磨损保持不变，即使只剩一点耐久也能反复使用。这个效果只对本次选中的工具生效，不改变工具类型和采掘等级要求。
- 自动补充工具时让上方漏斗朝下。收集产物的漏斗要放在**目标格下方**。机器正下方的漏斗会直接抽走机器里的工具，包括新工具和附魔工具。

### 两台机器的共同规则

- **红石**　信号从 0 变为正数时排队一次，脚本收到信号后延迟 4 游戏刻执行。持续通电不会连发，等待执行期间的额外脉冲会被忽略。中继器指向机器时可以强充能并点亮侧边红石粉。
- **漏斗**　上方朝下或侧面朝内的漏斗可以补货，下方漏斗可以抽取。每 8 游戏刻检查一次，每个漏斗每次最多转移 1 件。充能的漏斗会锁定。
- **回收机器**　生存模式用任意等级的镐可回收本体。徒手或用其他工具只会掉出库存中的物品。

## 放置器 Placer

让方形出口对准空气，在九格库存里放入圆石，接上按钮并按一次。移走生成的圆石，等信号归零后再按，便可放置下一块。

- **放置**　从有效槽位等概率抽选。前方被方块、玩家或生物挡住时不消耗物品。原木等柱状方块会按出口轴向调整。
- **声音**　成功放置并扣物后，从目标格中心播放对应的原版放置声。声音事件和音高范围参考 [Mojang 的原版声音表](https://github.com/Mojang/bedrock-samples/blob/v1.26.50.4/resource_pack/sounds.json)，音频由客户端提供。

## 放置方向和种植

| 投入物品 | 放置规则 |
| --- | --- |
| 活塞、黏性活塞、发射器、投掷器、木桶、放置器 | 工作面跟随出口，支持六向 |
| 侦测器 | 侦测面朝前，红点朝向放置器。电路可能产生反馈 |
| 漏斗 | 水平放置时输出朝前。向上或向下放置时输出都朝下 |
| 箱子、熔炉、南瓜、带釉陶瓦等 | 水平时跟随出口。垂直时采用玩家放下放置器时的水平视线方向，旧方块缺省向北 |
| 原木和柱状方块 | 轴向与出口所在轴一致 |
| 双格花草 | 目标格和上方一格都可用时才种植 |
| 海带、海草、海泡菜 | 放入有合适基底的水源格，保留水体 |
| 睡莲 | 放在水面或冰面上方的空气格 |

放置器共支持 [480 种投入物品](SUPPORTED_BLOCKS.txt)，包括原有 272 种、136 种新增普通及功能方块和 72 种植物相关物品。清单列的是投入物品 ID。例如小麦要投入小麦种子，甘蔗对应的方块 ID 为 `minecraft:reeds`。

- **耕地**　将放置器朝向耕地上方的空气格。投入小麦种子、胡萝卜、马铃薯、甜菜种子、南瓜种子、西瓜种子、火把花种子或瓶子草荚果。
- **特殊条件**　甘蔗基底旁要有水。仙人掌侧面要留空，适合用向下的放置器。可可豆需要侧面的丛林木，发光浆果和孢子花需要顶部支撑。下界疣种在灵魂沙上。
- **选料**　先按目标环境过滤槽位，再从可用槽位中等概率选择。出口被挡、没有合适基底或上方空间不足时，不消耗对应的物品。

## 已知限制

破坏器依据采掘标签判断工具类型和等级，按游戏规则生成掉落物。徒手挖掘限原版方块，仍会跳过受保护的目标。其他附加包中缺少采掘标签的方块可能无法识别。破坏器生成物品掉落，不模拟玩家的经验获取。

放置器仅处理[清单](SUPPORTED_BLOCKS.txt)中的物品。种植按已适配的基底和环境判断，特殊地形或其他附加包的基底可能无法识别。暂不支持台阶、门、床、装有物品的潜影盒等特殊方块。比较器暂时无法读取库存，漏斗矿车和投掷器直接注入尚未适配。高频电路中，搬运时序与原版漏斗可能有差异。

## 从源码构建

需要 Node.js 22 或更高版本和 npm。依赖版本记录在 `package-lock.json`。

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run verify
```

安装包输出到 `dist/More Functional block.mcaddon`。行为包与资源包分别输出到 `dist/Placer_BP` 和 `dist/Placer_RP`。

| 路径 | 内容 |
| --- | --- |
| [src/](src/) | 工具筛选、破坏、放置逻辑、方向、方块清单、红石、漏斗和音效 |
| [packs/](packs/) | 方块、物品、配方、模型、像素材质和中英文文本 |
| [tests/](tests/) | 挖掘、放置、红石、漏斗、方向、声音与方块注册表测试 |
| [scripts/](scripts/) | 构建、校验和素材生成工具。修改贴图生成器后运行 `npm run assets` |

## 许可证

项目代码和原创素材采用 [MIT 许可证](LICENSE)。本项目是独立开发的 Minecraft 附加包，与 Mojang 或 Microsoft 没有隶属关系。
