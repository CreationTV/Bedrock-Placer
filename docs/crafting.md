# 增强型合成器配方数据与匹配引擎

`src/crafting/` 是离线、纯 TypeScript 的 Minecraft Bedrock 工作台配方数据层。
运行时不读取行为包样本或网络，也不依赖 `@minecraft/server`。调用方把九格合成栏
按行优先（左上角是下标 0，右下角是下标 8）传进来，即可得到首个命中或全部命中。

## 1. 数据来源与授权

数据由 `scripts/generate-crafting.mjs` 从本工作区的官方样本生成，当前基准为：

| 内容 | 来源 | 授权说明 |
| --- | --- | --- |
| 工作台配方、物品定义与字段约束 | `Mojang/bedrock-samples` 标签 `v1.26.50.4`（`recipe140/source`；`version.json` 日期 2026-09-15） | `(c) Mojang AB. All rights reserved.`，受 Minecraft EULA 约束，**不是 MIT** |
| 物品规范名清单 | 开发依赖 `@minecraft/vanilla-data@1.26.50` 与官方 `mojang-items.json` | 仅用于生成和校验规范物品 ID |
| 11 个物品标签的成员 | [Bedrock Wiki: Vanilla Item Tags](https://wiki.bedrock.dev/items/vanilla-item-tags)，转录于 2026-12-21，保存在 `scripts/crafting-tags.json` | 页面文字内容为 CC BY 4.0；仅转录标签名和成员，署名见该 JSON 与 `THIRD_PARTY_NOTICES.md` |

派生的 `src/crafting/data.ts` 不是项目原创素材，也不重新许可为项目代码许可。
完整来源、原授权文本和限制见 `THIRD_PARTY_NOTICES.md` 第 5 节。项目自身的
1.4.0 源码许可见根 `LICENSE`（PolyForm-Noncommercial-1.0.0）；历史上已发布的
1.3.0 及更早版本的 MIT 授权不受本次新增内容影响。

## 2. `data.ts` 的内容与规范化

当前快照包含 **1,281 条工作台配方**：1,049 条有形状、232 条无形状；共 1,276 个
不同配方标识符（原版数据中有 5 个标识符各对应两条记录，均保留），以及 11 个标签：

`minecraft:coals`、`minecraft:egg`、`minecraft:logs`、`minecraft:metal_nuggets`、
`minecraft:mushrooms_for_stew`、`minecraft:planks`、`minecraft:soul_fire_base_blocks`、
`minecraft:stone_crafting_materials`、`minecraft:stone_tool_materials`、
`minecraft:wooden_slabs`、`minecraft:wool`。

规范化规则：

- **配方标识与产物分开**：`recipe.id` 保留原版配方标识（例如箱子是
  `minecraft:Chest_recipeId`）；`result.id` 才是合成产物（`minecraft:chest`）。
  不能用产物 ID 反查唯一配方。
- **有形状配方**：裁剪后的有效 `width` / `height` 为 1–3，`pattern` 按行优先展开，
  `null` 表示外接矩形内必须是空格。官方缺长度的行由生成器向右补齐；空格会被保留，
  因此有孔的形状不会误匹配实心图案。官方快照没有 `assume_symmetry: false`，
  引擎按原版默认允许水平镜像，但保持高度、宽度与上下位置不变。
- **无形状配方**：`ingredients` 的每一项占一个不同的占用格。官方 `count: N` 已展开为
  N 个要求，例如甜菜汤 7 项（碗加 6 个甜菜根）、下界合金锭 8 项（4 下界合金碎片加
  4 金锭）。顺序任意；相同需求与重叠标签用二分图最大匹配判定，不能只做逐项贪心。
- **输入**：`{ item }` 按物品 ID 匹配；`{ item, data }` 还要求格子显式提供相同数据值；
  `{ tag }` 展开为标签成员；`{ anyOf: [...] }` 仅用于旧版原木变体等固定候选集合。
  裸字符串格子等同未指定数据值，不能命中要求 `data` 的原料。
- **产物与数据值**：`result` 是主产物 `{ id, count, data? }`。`data` 只在有实际变体
  语义时保留，例如旗帜、谜之炖菜、空地图的数据值。旧版羊毛/染料/船/地毯/头颅/旗帜
  图案等 ID 会规范化为现代物品名；方块状态残留或扁平化物品上的陈旧数据值会丢弃，
  例如竹筏原料的 `bamboo_planks` 不再携带旧数据值。
- **容器返还**：原版结果数组的首项是 `result`。生成器会核对其余项恰好等于被消耗
  容器的返还数量，并把“输入物品 → 返还物品”写入 `remainders`。返回结果按九个格子
  对齐，只填被消耗容器的槽位（例如蛋糕的 3 个牛奶桶各返还 1 个桶，蜂蜜块返还 4 个
  玻璃瓶）。

## 3. 排序与匹配语义

索引中的 `recipes` 是输入的已排序副本，并已冻结。顺序与 Bedrock 优先级一致：

1. `priority` 数值小者优先（默认 0，可为负数）；
2. 同优先级时 `shaped` 排在 `shapeless` 前；
3. 再按 `id` 的严格码点字典序升序；完全相同的比较键保持输入稳定顺序。

`match(grid)` 返回该顺序下的第一条命中，`matchAll(grid)` 返回所有命中。两个函数
都只接受长度 9、单元格为非空字符串/合法 `{ item, data? }`/`undefined` 的数组；
格式错误、全空网格或无命中时分别返回 `undefined` 和 `[]`。`getRecipesByOutput`
只按产物查询（可用 `data` 进一步过滤），`getRecipesById` 保留原版重复记录。

典型的原版冲突：

- 火药的 `minecraft:FireCharge_coal_sulphur_recipeId` 有两条同名记录：优先级 -1 的
  配方用 `minecraft:coals` 标签，优先级 0 的配方显式要求煤炭。煤炭格两条都命中，
  标签版先返回；木炭同时命中标签版和单独的 `FireCharge_blaze_powder_coal_sulphur_recipeId`
  （优先级 0），标签版仍先返回。
- 熔炉的通用标签配方优先级 -1，黑石专用配方优先级 2，同一摆放会返回两条，
  `match` 取通用配方。
- 火把的 `minecraft:torch` 是使用 `minecraft:coals` 标签的优先级 -1 配方，
  先于两条优先级 0、分别显式要求木炭或煤炭的配方。

## 4. 候选索引与查找复杂度

`createCraftingIndex` 在构建时一次遍历有序配方，预建两级桶：

`占用格数 → 首个占用物品 ID → 按原顺序保存的候选配方数组`

查询时的“首个占用物品”是九格中按行优先遇到的第一个非空格子的物品 ID。每个配方
进入哪些物品桶由以下不变量保证：

- **有形状**：匹配要求占用格数等于 `pattern` 中非 `null` 项的数量，且外接矩形宽高
  等于 `width` / `height`。配方最上方占用行里最左与最右的非空原料，分别是正向摆放
  和水平镜像摆放时九格首个占用格必须满足的原料；把它们展开成具体物品 ID（包括标签
  成员、`anyOf` 成员）加入该配方的桶。任一角为空时不需要索引该侧。
- **无形状**：任意原料都可落在九格的第一个占用格上，因此把配方每个原料能接受的
  所有具体物品 ID 并入该配方的物品桶；若某个原料是空标签或空 `anyOf`，配方不可能
  命中，直接不进入索引。

桶在遍历有序配方时用 `push` 追加，而且同一配方在同一桶只加入一次，所以桶内顺序
就是全局优先级/种类/标识顺序，无需匹配时再排序。查询先一次规范化并缓存占用数、
边界和首个物品，然后只取对应桶：

- `match` 按桶内顺序检查，遇到首条命中立即构造结果并返回，不访问后面的候选；
- `matchAll` 只检查同一个桶，收集全部命中，因此结果就是全表扫描结果的有序子序列；
- 空桶直接失败，不构造任何结果，也不遍历 1,281 条配方。

候选集合不会漏掉命中：任何合法命中都必须与配方占用数相同，并让九格首个占用物品
满足上述锚点之一。测试对全部 1,281 条官方配方生成代表网格，覆盖不同摆放位置、
水平镜像与无序反序，断言每条配方都能由自己的网格在 `matchAll` 中返回，且
`match(grid)` 与 `matchAll(grid)[0]` 深度相等；另用 getter 探针确认 `match`
命中第一条后不再读取后续同优先级候选的 `pattern`。

## 5. 重新生成

前提：本机 Node.js、已安装 addon 开发依赖（类型检查需要 TypeScript），并且本地
官方样本位于 `../recipe140/source`（相对 `addon/`，即
`Placer-26.51/recipe140/source`）。生成器只读本地文件，不联网。

在 `addon/` 目录执行：

```powershell
node scripts/generate-crafting.mjs
```

默认输入是 `../recipe140/source`，默认覆盖 `src/crafting/data.ts`。也可显式指定
样本根目录与输出路径：

```powershell
node scripts/generate-crafting.mjs <samples-root> <output-file>
```

`<output-file>` 建议写到临时位置先审查，再替换 `src/crafting/data.ts`。生成器会：

1. 读取 `version.json`、`mojang-items.json`、`behavior_pack/recipes/*.json` 与物品
   定义中的标签；检查样本版本和所有产物/原料的规范名；
2. 按 `scripts/crafting-tags.json` 展开标签，校验被配方引用的每个标签都有成员且
   成员都存在；当前快照恰好使用 11 个标签；
3. 规范化旧版 ID、数据值、有形状行长度、无形状数量和容器返还，执行交叉校验
   （未知物品、非法数据值、容器返还数量不匹配会直接失败）；
4. 写出 `CRAFTING_TAGS`、`CRAFTING_RECIPES`、类型别名及指向本文档的头部注释，
   并在标准输出报告计数、重复标识与容器返还。

重新生成后运行 `npm.cmd run typecheck` 验证类型，再运行测试；纯引擎测试位于
`tests/crafting.test.ts`。本生成器只产出离线配方数据，不修改贴图、语言文件、
脚本包或行为包清单；原创增强合成器贴图与模型由独立的资产脚本管理。
