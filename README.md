# moonlight-garden-handytools

**v0.4.0** · [更新公告](RELEASE_NOTES_0.4.0.md) · [从 0.3.1 升级](#从-031-升级) · [配置样例](config.example.json)

给 [月光花园](https://moonlightgarden.space/) 玩家的非官方 MCP 工具。用自己的花园 MCP 连接即可，不依赖特定 Agent 客户端。项目不提供账号或凭据。

五个工具可以分别启用。它们把常用查询合在一起，精简返回内容，交给 Agent 或玩家决定下一步。工具只在收到调用时运行，没有定时器。

| 工具 | 能看到或完成什么 | 调用时会发生什么 |
| --- | --- | --- |
| `farm_brief` | 日常照料简报、四天天气、牛羊与毛线。可单查蜜蜂、厨房、鸡小院、伙伴、钓鱼、染色详情 | 只查状态和商店，不领取礼物 |
| `garden_news` | 门廊访客、伙伴外出、老蜂回访、邻居留言、许愿井、礼物提示和最新公告 | **默认不拆信、不听回音**。两项可分别开启，始终不领礼物 |
| `daily_routine` | 打零工三次，可选从最新 50 道菜更新贵菜账和独立的 1 分菜账 | 会打工和写本地记录，不买饵、不钓鱼 |
| `recipe_check` | 核对今日做菜次数和实时库存，按单次增值列出能做和只缺一种材料的菜 | 会保存原料直售价，游戏查背包可能自动领取待领礼物。不做菜、不卖菜 |
| `fishing_trip` | 自选五种鱼饵各钓几杆，逐杆返回结果 | **会自动消耗 moon 购买缺少的鱼饵，并消耗鱼饵和钓鱼次数** |

> **只想查鱼饵价格和库存，请用 `farm_brief({detail:"fish"})`。** 给 `fishing_trip` 传入正数会直接执行。工具先抵扣库存，再检查全部缺饵的总费用。余额不足时一笔也不买，余额充足时不会再次要求确认。

## 可选的积累 moon 菜谱方案

1. 调用 `daily_routine` 时，从当时最新的 50 道菜里筛选新菜，按 `dishItemId` 去重写入贵菜账。**售价前 5 只作预览，50 道都参与筛选。**
2. 做菜前调用 `recipe_check`，看哪些菜材料齐全、今天还能做几次。工具会把本次查到的原料直售价保存到本地，供以后估价。
3. 优先考虑单次增值高的菜。例如成品卖 541 moon，三份原料各能直接卖 28、42、150 moon，做一次比直接卖原料多赚 **321 moon**。

贵菜账按增值降序排列。已知增值的新菜默认至少要赚 100 moon 才收录。暂时缺价的配方也会保留，排在末尾。首次使用时价格表可能为空。已有记录会重新估价，但不会因低于门槛被删除。

这套方案可能加快游戏进度，收益取决于手头的材料。若不需要，请让 Agent 把 `recipeLedger.enabledInDailyRoutine` 设为 `false`，并从 `enabledTools` 移除 `recipe_check`。其他工具照常使用。

## 重点配置

这些设置都放在同一份 JSON 配置中，无须改代码：

| 需求 | 配置项 | 说明 |
| --- | --- | --- |
| **开关菜谱拉取与贵菜账记录** | `recipeLedger.enabledInDailyRoutine` | 一个总开关：两项一起开、一起关 |
| **新菜增值门槛** | `recipeLedger.minimumValueAdded` | 默认 `100`，非负整数，`0` 关闭筛选，只影响新收录的菜 |
| **自动拆信** | `gardenNews.readMail` | 默认 `false`，开启后有未读提示时读取邻居留言、私人信件和明信片 |
| **自动听回音** | `gardenNews.listenToWishes` | 默认 `false`，开启后有提醒时读取回音，游戏会撤下提醒 |
| **开关 1 分菜账** | `recipeLedger.onePointEnabled` | 默认关闭；开启后随同一次菜谱墙查询写入独立账本，需同时开启菜谱总开关 |
| **修改贵菜账保存路径** | `recipeLedger.directory` | 所有 profile 的存储根目录；绝对路径，或 `null` 使用系统默认目录 |
| **修改贵菜账文件名** | `recipeLedger.fileName` | 普通文件名，不含目录 |
| **关闭／开启白菜提示** | `farmBrief.cabbageHintEnabled` | 默认 `true`；`false` 隐藏白菜库存和缺口，鸡和牛照常显示 |
| **修改白菜缺口公式** | `farmBrief.cabbagePlantGapFormula` | 默认 `chickenCount * 2 - cabbageInInventory`；保留正负值 |
| 选择接入哪些工具 | `enabledTools` | 五个工具独立注册；可以只启用一个 |
| 隔离多个花园账号 | `profileId` | 本地账号标签，每个账号应使用不同值 |

`recipe_check` 依赖本地贵菜账；文件不存在或格式错误时返回 `errors.ledger`，不会拼空列表假装“没有能做的菜”。关闭日常写账不会自动禁用 `recipe_check`，请按需要单独移除。

## 安装

要求：Node.js 20 或更新版本，以及可用的月光花园 Streamable HTTP MCP 地址。

### 下载指定 Release

在 [Releases](https://github.com/shikihuang04/moonlight-garden-handytools/releases) 选择需要的版本，下载该版本的 **Source code (zip)** 或 **Source code (tar.gz)**，解压后在项目目录运行：

```sh
npm ci
npm run build
# 仅首次安装且没有个人配置时执行
cp -n config.example.json moonlight-garden-handytools.config.json
```

Source code 是源码包，不是免依赖的单文件程序，需要安装依赖并构建。Windows 首次安装可用文件管理器复制配置样例。已有配置的升级用户**不要执行最后一步覆盖原配置**。

### 从仓库开发源安装

```sh
git clone https://github.com/shikihuang04/moonlight-garden-handytools.git
cd moonlight-garden-handytools
npm ci
npm run build
# 仅首次安装且没有个人配置时执行
cp -n config.example.json moonlight-garden-handytools.config.json
```

仓库默认分支可能包含未发布开发改动；需要固定版本时优先使用 Release 对应的标签／源码包。

连接信息只从环境变量读取：

- `MOONLIGHT_GARDEN_MCP_URL`：必填，花园 MCP 地址；公网地址必须使用 HTTPS。
- `MOONLIGHT_GARDEN_MCP_TOKEN`：可选，需要 Bearer token 时填写，不需要时省略。

不会把 URL/token 写入贵菜账或每日状态；不要分享真实凭据。

## MCP 客户端配置

通用 stdio 配置如下，路径替换成你的绝对路径。各客户端外层配置可能不同，启动命令、参数和环境变量含义相同。

```json
{
  "mcpServers": {
    "moonlight-garden-handytools": {
      "command": "node",
      "args": [
        "/absolute/path/moonlight-garden-handytools/dist/index.js",
        "--config",
        "/absolute/path/moonlight-garden-handytools/moonlight-garden-handytools.config.json"
      ],
      "env": {
        "MOONLIGHT_GARDEN_MCP_URL": "https://your-moonlight-garden-mcp.example/mcp",
        "MOONLIGHT_GARDEN_MCP_TOKEN": "your-token-if-required"
      }
    }
  }
}
```

不需要 token 时删除整个 `MOONLIGHT_GARDEN_MCP_TOKEN` 条目，不能保留示例文字。保存后重载 MCP 客户端。

## 配置文件与本地数据

```json
{
  "profileId": "default",
  "enabledTools": ["daily_routine", "farm_brief", "recipe_check", "fishing_trip", "garden_news"],
  "recipeLedger": {
    "enabledInDailyRoutine": true,
    "onePointEnabled": false,
    "minimumValueAdded": 100,
    "directory": null,
    "fileName": "moonlight-garden-expensive-recipes.md"
  },
  "gardenNews": {
    "readMail": false,
    "listenToWishes": false
  },
  "farmBrief": {
    "cabbageHintEnabled": true,
    "cabbagePlantGapFormula": "chickenCount * 2 - cabbageInInventory"
  }
}
```

省略 `enabledTools` 时默认注册五个工具。已经明确列出工具的旧配置继续使用原列表。想单独启用花园新鲜事，请在原列表中加上 `"garden_news"`，保存后重载 MCP。只添加工具不会开启拆信或听回音。启用时最新公告移到新鲜事，未启用时公告仍在简报。

`profileId` 是自行填写的本地标签，不是服务器用户 ID，也不从 token 推导。允许英文字母、数字、点、下划线和连字符，最多 64 个字符。切换花园账号时同步切换它，避免误用其他账号的账本或每日状态。

`recipeLedger.enabledInDailyRoutine`：`true` 同时拉菜谱并写账；`false` 两步一起关闭，只保留三次打工。不会影响独立 `fishing_trip` 或 `farm_brief`。

`recipeLedger.onePointEnabled` 缺省为 `false`。设为 `true` 后，日常菜谱总开关开启时才会读取和更新独立的 1 分菜账。两道开关任一关闭时，已有 1 分菜账会保留，下次调用日常会跳过这本账的创建、读取和写入。

`recipeLedger.directory` 是存储根目录，必须是绝对路径；不展开 `~`，相对路径被拒绝。`null` 使用默认值：

- macOS：`~/Library/Application Support/moonlight-garden-handytools`
- Windows：`%LOCALAPPDATA%/moonlight-garden-handytools`
- Linux：`$XDG_DATA_HOME/moonlight-garden-handytools`；未设置时为 `~/.local/share/moonlight-garden-handytools`

实际数据位于 `<存储根目录>/profiles/<profileId>/`：

```text
profiles/default/
├── daily-routine-state.json
├── daily-routine-state.json.lock
├── fishing-trip.lock
├── moonlight-garden-expensive-recipes.md
├── moonlight-garden-expensive-recipes.md.bak
├── moonlight-garden-expensive-recipes.md.prices.json  # 原料直售价，随账本文件名变化
└── moonlight-garden-one-point-recipes.md  # 启用后生成
```

锁文件通常只在对应工具执行时存在；`.bak` 是写账前的备份。钓鱼锁不因时间久自动过期：进程异常退出留下锁时，先确认原进程确实停止，再移除该 profile 的 `fishing-trip.lock`；不要删每日记录来强行重跑。

`farmBrief.cabbageHintEnabled` 默认开启，旧配置无需新增字段即可沿用。设为 `false` 后不读取或校验白菜库存，不计算公式，也不返回 `cabbageInInventory`、`cabbagePlantGap`；原公式保留，再开启时继续使用。更改配置后重载 MCP 服务。

白菜公式支持数字、`chickenCount`、`cabbageInInventory`、括号和 `+ - * /`，由受限解析器计算，不执行 JavaScript。例如改为 `chickenCount * 3 - cabbageInInventory`。工具只返回数值，不自动补种；0 或负数不代表需要补种，不额外推算将来的喂鸡消耗。

## 时间与手动调用约定

工具生成的绝对时间为 UTC ISO 8601，例如 `2026-09-11T04:05:06.789Z`；剩余秒数不受时区影响。提醒需要本地时间时，由 Agent 按用户时区转换。

游戏日按 **UTC 00:00** 切换，日常幂等记录使用同一边界，不用用户所在地自然日。服务器剩余额度仍以上游实时返回为准。

`checkedAt` 是聚合结果的统一计算基准，不宣称土地、鸡舍等来自完全同时的服务器快照。各来源分次取数，已有相对秒数／中文倒计时可能有取整与查询间隔误差。

`festival.active.ends` 原样保留上游的结束日期／文字，不把它猜成一个 UTC 绝对时刻。

工具没有定时器、heartbeat 或自行醒来执行的入口；收到调用才运行。Agent 自主调用、用户让它调用或其他流程唤醒后调用，均不额外限制。

## `daily_routine`

按顺序执行：

1. `garden_work` 三次。
2. 总开关开启时查询 `kitchen({"command":"recipes 50"})`，按 `sell_value` 取前五用于预览，保留本次完整回包。
3. 用同一份回包中全部配方和本地价格表计算增值，只对新菜执行门槛筛选，按 `dishItemId` 更新贵菜账。
4. 同时开启 1 分菜账时，从同一份回包筛出所有评分为 1 的菜，更新独立账本。

**本版不买鱼饵、不钓鱼。** 用户或 Agent 已通过其他方式钓鱼、当天钓满，也不会因钓鱼步骤挡住写账。

步骤 ID 为 `garden_work_1 / garden_work_2 / garden_work_3 / recipes_top_5 / update_recipe_ledger`。每个成功步骤保留原始 `result`，菜谱步骤另带 `topRecipes`。贵菜账的主要字段如下。

- `dishItemId`：上游 `item`，去重主键，不另造 `recipeId`。
- `name`：上游菜名。
- `ingredientNames`：配方材料字符串原样保存；上游提供 ID 时也不翻译。
- `sellValue`：上游 `sell_value`。
- `ingredientSellValue` 和 `valueAdded` 分别表示各原料单件直售价之和与单次增值。缺价或映射不明确时两项均为 `null`。

每次写账重算整本账，按增值从高到低排列，同分按售价排序，无法估价的排最后。没有价格表时也可以收录，日常不会为了估价额外查背包。低于门槛的旧菜会保留，日后才查到价格的已收录菜也会保留。写入前将原账本备份到 `.bak`，再原子替换。额外备注可写在账本的 JSON 代码块外。

同一 UTC 日再次调用，已完成步骤不会重做；明确 `work_limit`／零剩余打工次数视为工具外已完成，继续菜谱步骤。普通失败返回 `status:"partial_failure"`、`failedStep`、此前结果和后续 `not_run`。取得前五不等于账本更新成功：写入失败会明确标为 `update_recipe_ledger` 失败，下次只重试写账。

### 可选的 1 分菜账

开启后，`daily_routine` 将最新 50 道菜中所有 `score === 1` 的菜录入同一 profile 目录下的 `moonlight-garden-one-point-recipes.md`，和贵菜账各自保存。首次建账带入 51 份已确认材料齐全的配方，未知菜名用「未查明」，未知 ID 和售价用 `null`。

已有账本不批量导入初始配方。日常新增时，同一 `dishItemId` 或同一组食材会合并，忽略食材排列顺序。后续遇到真实菜名、ID 或售价可补齐。账本按售价降序排序，未知售价排最后。

`update_one_point_recipe_ledger` 单独报告写入结果。写账失败后，同一游戏日再次调用会复用已保存的菜谱墙回包，补做未完成步骤。已有旧版当日菜谱回包时，首次开启也可直接用该回包更新 1 分菜账。

### 网络结果不确定时

打工请求已发出但未收到权威结果，保存为 `outcome_unknown`，总状态 `needs_resolution`；后续当天调用不自动重试或继续。

Agent 必须说明风险并由用户明确选择，不能自己代选：

```json
{"resolveUnknown":"assume_completed"}
```

记为用户确认完成，再继续；原动作未完成时会跳过它。

```json
{"resolveUnknown":"retry"}
```

明确重试，原动作已完成时可能重复打工。没有未知步骤时传恢复参数会报错，不执行新日常。

动作成功后本地每日状态写入失败，返回 `failedStep:"idempotency_state"` 并保留内存结果；预执行保存的未知状态防止下次盲目重做。修复磁盘／权限后仍按用户明确选择恢复。

## `fishing_trip`

**动作工具，会自动消耗 moon 购买商店里的缺少鱼饵，再钓鱼。** 工具内不额外询问是否支付；调用前由用户／Agent 确认本次杆数。客户端自己的权限审批仍适用。

五个可选非负整数参数，未填算 0：

| 参数 | 鱼饵 |
| --- | --- |
| `bread` | 小面包虫 |
| `moonworm` | 月光虫 |
| `stardust` | 星纹蚯蚓 |
| `moonhalo` | 月华饵 |
| `fullmoon` | 满月秘饵 |

例如 `{"fullmoon":2,"bread":3}`：先用满月秘饵钓 2 杆，再用小面包虫钓 3 杆。全部为 0（或 `{}`）直接成功返回 `status:"noop"` 和“未购买、未钓鱼。”，不查询、不创建锁、不购买、不钓鱼。

非零调用：

1. 查询今日剩余杆数；总请求超出时返回 `insufficient_casts` 和 `remainingCastCountBefore`，不购买、不钓鱼。
2. 查询实时鱼饵库存、五种商店价格及钱包。
3. 每种先抵扣库存：`quantityToBuy = max(0, requestedCasts - quantityBefore)`。
4. 合计**所有缺饵**费用：`requiredMoon = sum(quantityToBuy * unitPrice)`。总钱不够时返回 `insufficient_moon`，不先买某一种、不先钓几杆。
5. 全部够钱后自动买完所有需要的鱼饵，再逐杆 `cast 1 <key>`。购买和钓鱼均固定顺序：`fullmoon → moonhalo → stardust → moonworm → bread`。

没有每日一次限制，每次调用重新检查额度；同一 profile 的本地锁阻止同时执行两轮。不能阻止其他设备／原始花园工具同时花钱或钓鱼，因此实际动作仍可能被上游拒绝。

结果包括：

- `requestedCasts`、各类已确认 `purchasedBaitCounts`、已确认总花费 `spentMoon`。
- `purchasePlan`（原库存、缺多少、单价、预计费用）和 `requiredMoon`；预计不冒充实际消费。
- `purchases`：每次购买的原始 `result`、实际数量、费用及 `state`。
- `casts`：每杆 `castNumber / baitKey / state / result`，原样保留钓到的鱼、空杆或上游自动卖鱼结果。
- `remainingCastCountBefore` / `moonBalanceBefore` 是**执行前**的次数／余额，不是钓完后还剩多少。

空杆也消耗鱼饵和次数；背包满时上游可能自动卖鱼，本工具不改写这种结果。

### 失败与未知结果

任一购买或某一杆失败，立即停止全部剩余步骤；已完成购买、费用和每杆结果继续返回。`failedStep` 明确 `stage / state / code / error`，动作错误还带 `baitKey`，钓鱼错误带 `castNumber`。

- 明确拒绝：`state:"failed"`。
- 连接超时、断线、购买回包无法确认或钓鱼没有有效回包：`state:"unknown"`，**不自动重试**。
- `remainingSteps:"not_run"`、`notRunPurchaseKeys`、`notRunCastCount` 明确剩余没有执行的购买／杆数；失败或未知的当前一杆单列在 `casts`，不再算进未执行杆数。
- `purchaseTotalsComplete:false` 表示存在未知购买；数量／花费总计只包含已确认部分，**不代表未知购买没花钱**。

不会自动退款、回滚或补钓。钓鱼不持久保存逐杆幂等记录；未知结果后先查看原始 `fish status / log` 核验，再决定下一次调用。不要原样盲目重跑；客户端超时或进程中断也不代表动作没发生。

## `farm_brief`

调用 `farm_brief({})` 查看日常简报。门口有没有待领养的访客、哪些坛子空着，都能直接看到。0.4.0 还补充了以下信息。

- **天气**　一次看完今天到大后天的四天天气。
- **羊圈**　查看每只羊现在能剪几团毛。游戏明确提示有羊奶时，还会显示预计能拿到几瓶。
- **染色**　查看毛线库存和染色簿进度。
- **伙伴**　查看食物碗是否空着，里面还放着什么。
- **厨房**　果酱熬好后，简报和厨房详情都会显示 `jam_ready`。

### 六种详情，按需查询

**默认简报收起了部分明细。** 每次只传一个 `detail` 值，工具会返回 UTC 时间 `checkedAt` 和所选区块，无需重新拉取整份简报。

| 想看什么 | 调用示例 | 能查到的内容 |
| --- | --- | --- |
| 蜜蜂 | `farm_brief({detail:"bees"})` | 蜂箱成员、性状、偏好作物、图鉴和待选幼蜂 |
| 厨房 | `farm_brief({detail:"kitchen"})` | 每坛的原料、气味原文、成酒库存和售价 |
| 鸡小院 | `farm_brief({detail:"chickenYard"})` | 每只鸡的编号、名字、标签和品种 |
| 伙伴 | `farm_brief({detail:"pets"})` | 伙伴的外观、物种、成长阶段和当前动作 |
| 钓鱼 | `farm_brief({detail:"fish"})` | 五种鱼饵的物品 ID、名称、单价和库存，当天钓完也能查 |
| 染色 | `farm_brief({detail:"dye"})` | 各色毛线团数、见过的颜色、编织代号、染色图鉴和自己最近两次的配方与结果 |

每次查详情，蜜蜂、厨房、鸡小院和伙伴各需 1 次上游请求，钓鱼需 2 次，染色需 4 次。当天钓鱼次数用完后，日常简报的钓鱼区块只显示剩余杆数和余额。

### 日常简报的查询范围和返回字段

启用 `garden_news` 时，日常简报共发出 11 次上游请求，查询农场、鸡舍、蜜蜂、伙伴、厨房、节日、公园、钓鱼、老雁、月问状态及鱼饵商店。未启用时多查一次公告栏。

简报和详情都不执行种植、收获、浇水、喂鸡、蜜蜂操作、伙伴照料、开坛、公园游戏、买饵、钓鱼、染色或编织，也不调用可能自动领奖的 `inventory list`。上游 `pet status` 是否会触发过夜结算尚未确认。

| 区块 | 内容 |
| --- | --- |
| `plots` | 仅可耕地：`plotId / cropId / maturesInSeconds`，不包含房屋 |
| `maturingWithinHours` | 累计 1/2/4 小时未来成熟地块 ID；已成熟不进入 |
| 浇水 | `waterCooldownSeconds`、UTC `waterAvailableAt`、`maturesIfWateredPlotIds` |
| 鸡舍／白菜 | `chickens / chickenCount / cabbageInInventory / cabbagePlantGap` |
| 彩蛋孵化和鸡小院 | `incubator` 返回彩蛋、品种、剩余秒数和破壳标志；空箱为 `null` 并提示「孵化箱空着」。`chickenYard` 返回小院数量和容量 |
| `weather` | 按上游日期标签列出今天、明天、后天、大后天的天气代码及可用的显示名 |
| `sheep` | 羊的编号、名字、状态、能否剪毛和可剪团数 `woolBalls`。明确提示附带羊奶时，`milkBottlesIfSheared` 表示现在剪毛预计获得的瓶数，不计入库存。未提羊奶时省略。无法判断能否剪毛时 `canShear` 为 `null` |
| `wool` | 各色毛线物品 ID 和库存数量，关闭白菜提示后仍可查看 |
| `cows` | 牛数 `count`，以及每头牛的 `cowId/name/label/rawState/statusText`；复用 coop status |
| `bees` | 数量、容量、今日剩余采蜜次数、出行状态、回程时间和待选幼蜂数 `waitingYoungCount` |
| `pets` | 数量、空位、伙伴 ID 与名字、`needsTend`、门口招引或待领养状态和当前食物碗 `bowl` |
| `kitchen` | `jarsFree / jars`，**动态显示全部坛位，包括扩容后的坛和空坛编号** |
| `festival` | 当前 `active`，没有节日时为 `null`，不预告／推造日期 |
| `park` | `playsLeftToday` 和持有奖券数 `tickets`（不是今天赚的数量） |
| `fish` | 剩余次数与钱包余额。还有次数时返回五种鱼饵的 `key / name / unitPrice / quantity` |
| `moon` | 当前是否满月 `fullMoon`、距离满月天数 `daysUntilFullMoon` |
| `merchant` | 老雁在场、离开倒计时和货单查询提示，或「不在／查不到」 |
| `announcement` | 未启用 `garden_news` 时，最多一条标注为「最新公告」的公告，含正文和剩余展示天数 |
| `lab` | 月问今日鱼饵实验剩余次数 `triesLeftToday`，附实验日志与串粉簿提示。上游提供染色簿时，另有 `dyeBook` 和染色前查 `lab("dye")` 的提示 |

空地成熟时间 `null`，已熟为 0，生长中为正数；1 小时内成熟也进入 2 和 4 小时列表。`maturesIfWateredPlotIds` 根据当前 `farm status.sky.weather`：雨天 `rain` 为 1—3600 秒，其他有效天气为 1—1800 秒，两端均包含；是否现在可浇水另看冷却。天气缺失／无效时省略预测列表并返回 `errors.waterPrediction`，土地和冷却照常返回，不把未知当空列表。

鸡饥饿时 `eggReadyInSeconds:null`，蛋待收为 0，正在下蛋为正数；使用权威鸡编号。土地 `cropId`（如 `polar_grape`）与背包材料 ID（如 `crop_polar_grape`）不是同一个字符串，不能直接混用。

小牛的 `rawState` 保留上游值（已见 `making/ready/hungry`），`statusText` 原样保留，包括近似倒计时。不从文字或旧喂食回执生成精确产奶时间，不喂牛或挤奶。缺失／无效 cows 写入 `errors.cows` 并省略牛区块；合法空数组才代表零头，鸡和牛独立解析。

### 染色详情

想知道手里的毛线能用哪个字画图案，调用 `farm_brief({detail:"dye"})`。这四次查询只在查染色详情时发出，不增加日常简报的请求数。

| 返回字段 | 含义 |
| --- | --- |
| `dye.yarn` | 毛线中文名及现有团数，例如 `{"藤紫毛线":1}` |
| `dye.colorsSeen` | 自己见过的颜色，可能包括已用完的颜色 |
| `dye.letters` | 工作台提供的编织代号原文，例如 `紫=藤紫 怪=说不清`。即使空库存也可能显示代号 |
| `dye.dyeBook` | 染色簿总记录数 `records` 和图鉴进度 `codex` |
| `dye.recentRecipes` | 自己最近两条记录，包含编号 `id`、游戏日期 `date`、配方原文 `pot` 和染色结果 `result`。未显示的加料不推测 |

工具只查询 `house("craft dye")`、`house("craft knit")`、`lab("status")` 和 `lab("dye 2 mine")`。不会染色、试织、制作衣物或消耗材料。某项查询失败时，`errors` 会标明来源，已查到的内容仍然返回。

### 蜜蜂

`tripState`：`home / away / ready_to_settle`。采蜜中有权威 `back_at` 就转 UTC `backAt`；缺少时返回 `backAt:null` 和原始倒计时 `backInText`，不根据中文近似时间伪造精确时刻。在家或等待卸货时两者为 `null`。固定四小时的行程时长不进入简报。

蜜蜂详情中的 `hive` 返回 `beeId/index/name/label/colorId/patternId/preferenceId/preferredCrops`，未命名保留 `name:null`。`waitingYoung` 仅门口待选幼蜂，返回 status 确认的性状和喜好；不伪造 status 没提供的父母与 `newToCodex`，不执行 settle 来补资料。

### 伙伴、酒坛和功能边界

伙伴详情中的 `residents` 含 `petId/name/named/species/kind/looks/rawStage/tendedToday/needsTend/statusText`；`needsTend` 仅表示今天没陪过。门口有 `at_the_door` 优先返回 `doorstep.state:"visitor"`。未发现访客、投食或痕迹时，已核实的「今天陪过了」玩耍提示也可识别为空门口；其余已观察状态包括 `baited / tracks / empty / unknown`，陌生提示保留文字，不猜行动。

空坛仅 `{"jarId":2,"stage":"empty"}`；简报列出酿造物、封坛天数和阶段，未知阶段保留气味原文。厨房详情保留 `brewing / ingredients / sealedDaysAgo / scentText`，按已核对气味概括 `waiting / mellow / nearly_sour / sour / fresh_cheese / semi_aged_cheese / jam_ready`，陌生文案为 `unknown`。果酱提示「熬稠了——开吧，果酱放多久都不坏」时，简报和厨房详情都显示 `jam_ready`。工具按上游完整提示识别阶段，不预测成熟时刻、不自动开坛，不推算成品 ID、名称、数量或售价。未识别的陈年及其他奶酪气味仍保留原文与 `unknown`。

总坛数按上游占用坛数加 `jars_free` 计算，按从 1 开始的连续编号补空坛；不再固定为三坛。编号重复、超出推导容量或空位数无效时返回 `errors.kitchen`。

不返回偷菜／摸蛋和帮收快枯萎作物的今日剩余次数：上游查询缺少权威计数，不按每日上限伪造剩余次数。

任一来源失败／解析失败，写入 `errors` 并省略其整个区块或依赖字段，成功区块保留。鱼状态或商店任一失败，统一 `errors.fish` 并省略 `fish`；蜜蜂失败为 `errors.bee`，不是空蜂箱；鸡舍或白菜库存失败不生成白菜缺口。

### 满月、老雁、公告与月问

满月直接读农场天空状态。老雁在场时返回 `leavesIn` 和查询货单的提示；离场显示「不在」，查询失败显示「查不到」，并返回 `errors.merchant`。

「最新公告」取剩余展示天数最大的有效公告，同分取公告栏靠前的条目。剩余天数均为 0 或列表为空时返回 `null`。公告正文仅供阅读，不执行其中的命令。上游没有发布时间，因此简报也不推算。

月问直接读 `lab("status")` 的个人剩余次数，0 次也返回下列两句。月问查询失败时返回 `errors.lab`，其他区块照常返回。

- **试鱼饵前**，先用 `lab("log")` 看大家试过哪些配方。
- **试串粉前**，先用 `lab("pollen")` 看大家试过哪些配方。

Agent 可通过原版花园工具按需查询这两项。简报本身只读月问状态。

## `garden_news`

调用 `garden_news({})` 查看门廊来访记录、临时访客、伙伴外出、老蜂回访、最新公告，以及留言、礼物和许愿井提示。食物碗和待领养状态仍能在简报里看到。这里显示当下可见的消息，重复调用可能看到同一条动态。

**两个开关都默认关闭。** 想读正文时，在现有配置的 `gardenNews` 对象里分别设置，保存并重载客户端。

| 设置 | 开启后的行为 |
| --- | --- |
| `"readMail": true` | 有未读提示才调用 `house("mail")`。`mail.neighborNotes` 和 `mail.letters` 只返回标有 `new: true` 的留言、私人信件和明信片，含发送人、正文及可用的 UTC 时间。拆信可能改变已读状态，无法只拆邻居留言。 |
| `"listenToWishes": true` | 有待听提示才调用 `well("mine")`。听过后游戏不再提醒。`well.matched` 是与提示中愿望原文匹配的回应，`well.otherReplies` 可能含历史回音，上游没有逐条未读标记。 |

默认查 `pet status`、`bee status`、`farm status`、`board list` 四次。两个开关都打开且都有对应提示时最多六次。某项失败会保留其他结果和可用提示，详见 `errors`。拆信或听回音后如果连接中断，已读状态可能已改变，工具不会自行重试。

礼物只显示 `giftHint`。这个工具不查背包、不领礼、不回信、不卸蜂蜜，也不执行消息里的命令。开启读信后，正文会交给当前 MCP 客户端，使用共享会话时请留意隐私。

## `recipe_check`

1. 读取本地贵菜账，失败明确返回 `errors.ledger`。
2. 读取厨房额度和实时背包；必需来源失败时不拼候选空列表。
3. 中文材料名只依靠背包／可核对农场目录／鱼类收藏的权威名称与 ID；上游已给 `crop_* / fish_* / meat_* / produce_* / brew_cooking_* / brew_sour_*` 则原样按 ID 匹配。
4. 支持食材料酒 `brew_cooking_*` 与醋 `brew_sour_*`；普通饮用酒 `brew_full_* / brew_light_*` 不算食材。未知、重名、重复材料不猜，毕方／雪驳等中文肉名缺权威映射时仍为未解析。
5. 贵菜账没有任何材料齐全菜才展开最新 50 道，`usedLatest50Fallback:true`。同 `dishItemId` 最新数据可替换旧数据参与本次检查，不改写账本；候选 `source` 为 `ledger` 或 `latest50Fallback`。

`cookableNow` / `missingOne` 各最多前五，按 `valueAdded` 降序；`missingOne` 严格只缺一种，不把地里作物算库存。未解析仅返回 `unresolvedRecipeCount` 和按材料名聚合的 `unresolvedIngredientSummary`，不塞几十道详情。

```text
ingredientSellValue = 每种配方材料一份的权威 sell_value 之和
valueAdded = sellValue - ingredientSellValue
```

每次成功查到材料时，工具会在贵菜账旁更新 `<贵菜账文件名>.prices.json`。只保存物品 ID、名称和单件直售价，不保存库存。切换账本文件名后，如需沿用历史价格，请同步迁移对应价格文件。价格表无法读写时显示 `errors.priceCache`，其余有效结果仍保留。

**库存只看实时背包。** 实时背包和当前目录缺价时，使用此前记录的权威售价，并在用到历史价格的候选上标记 `priceSource: "cached"`。历史售价可能变化。缺少一种食材时，即使能用旧价格估值，也仍在 `missingOne` 中。

不乘库存数量。背包实时单件卖价优先；农场目录只补 `sell_value`，种子购买价 `price` 永不参与增值。缺失材料没有权威售价时，`ingredientSellValue/valueAdded:null`，`valueAddedStatus:"missingIngredientSellValueUnavailable"`，不能用成品价冒充增值。

`cookableNow` 表示材料齐全，不一定有今日额度；`canCookAnyNow = remainingCookCount > 0 && cookableNow.length > 0`。不会自动做菜、卖菜，也不替 Agent 决定为了材料去种地、钓鱼或打猎。

### 自动领奖回执

`inventory list` 可能自动领取待领礼物，所以严格来说不是完全只读。上游本次返回 `received_gifts` 时额外带：

```json
{
  "receivedGifts": [{
    "fromName": "送礼者",
    "receivedAt": "2026-09-11T04:05:06.789Z",
    "itemId": "crop_cabbage",
    "itemName": "白菜",
    "quantity": 2
  }]
}
```

时间是本次领取／观测 UTC 时间，不是对方发送时间；上游没有提供权威发送时间。未领奖省略回执；回执解析失败明确 `errors.receivedGifts`，不会编造送礼者或时间。

### 单独接入时初始化贵菜账

将 [recipe-ledger.example.md](recipe-ledger.example.md) 复制到配置的 `<存储根目录>/profiles/<profileId>/`，命名为 `recipeLedger.fileName`。空账本最小格式：

````markdown
# Moonlight Garden expensive recipes

```json
[]
```
````

空账本有效，会走最新 50 兜底，但 `recipe_check` 只更新价格表，不改贵菜账；积累需启用日常菜谱功能或自行维护账本。不要仅为创建账本试跑日常，它会真实打工。

## Operit：面板接入失败时的终端绕行

**这是一种绕过面板的调用方式，不是修复 Operit 管理页。** [Operit 1.12.2（versionCode 51）反馈](https://github.com/shikihuang04/moonlight-garden-handytools/issues/1)来自 Android / proot Ubuntu、Node.js v20.20.2：管理页仍“验证失败”、工具不在 Agent 可用列表；反馈者自己的终端脚本真实调用过 `farm_brief`，未验证其他工具。没有要求重装 Operit。

本仓库 [scripts/call-tool.mjs](scripts/call-tool.mjs) 连接本地 stdio 服务、调用一次工具、输出结果并关闭，不自动重试、不注册到 Operit 面板。本示例的验证环境为 macOS / Node.js 24、真实 stdio 服务和模拟花园；**本示例及新增钓鱼工具的 Android / Operit 兼容性未得到实测验证**。已有可用绕行脚本／正常 MCP 接入者无需更换。

### 准备凭据和目录

在 Linux 中已完成 `npm ci`、`npm run build` 的项目目录操作，确保同一目录有 `dist/index.js`、`node_modules/`、`scripts/call-tool.mjs`；不要误用 Android 下载目录另一份没有依赖的副本。

不需重装、移动账本或修改其他插件。用本地编辑器创建 `.env`，不要将真实凭据放进聊天或命令历史：

```dotenv
MOONLIGHT_GARDEN_MCP_URL="https://your-moonlight-garden-mcp.example/mcp"
# 不需要 token 时省略下面一行。
MOONLIGHT_GARDEN_MCP_TOKEN="your-token-if-required"
```

```sh
chmod 600 .env
```

`.env` 仅本机保留，不分享／提交。下方 `--env-file` 要求 Node.js **20.6+**；已有正确进程环境变量时可省略，它们优先于 `.env`，切换账号注意旧值。

`--config` 使用原配置、相同 `profileId` 和目录，复用原账本／幂等记录；一直使用默认配置者可省略。不要为绕行建立另一个 profile。

### 查询调用

```sh
# 仅列启用工具，不查询上游。
node --env-file=.env scripts/call-tool.mjs list --config moonlight-garden-handytools.config.json

# 聚合简报，不执行花园动作。
node --env-file=.env scripts/call-tool.mjs farm_brief --config moonlight-garden-handytools.config.json

# 单查厨房详情。
node --env-file=.env scripts/call-tool.mjs farm_brief --args '{"detail":"kitchen"}' --config moonlight-garden-handytools.config.json

# 新鲜事，按配置可能拆信或听回音。
node --env-file=.env scripts/call-tool.mjs garden_news --config moonlight-garden-handytools.config.json

# 检查菜谱，可能自动领取待领礼物。
node --env-file=.env scripts/call-tool.mjs recipe_check --config moonlight-garden-handytools.config.json
```

`list` 成功只证明本地握手／发现工具成功；简报中实际状态和对应来源无 `errors` 才证明查询成功。已有实测者无需为反馈重复调用。Agent 需具备终端能力及授权；仍是终端命令，不等于面板已修复。

### 动作调用：不要用来测试接入

```sh
# 真实打工，并可能写账；本版不钓鱼。
node --env-file=.env scripts/call-tool.mjs daily_routine --config moonlight-garden-handytools.config.json

# 真实花 moon 补买缺饵，再钓 2 杆满月秘饵、3 杆小面包虫。
node --env-file=.env scripts/call-tool.mjs fishing_trip --config moonlight-garden-handytools.config.json --args '{"fullmoon":2,"bread":3}'
```

只有确实要执行时才用这些命令。未知日常恢复通过 `--args` 传 JSON，仍需用户明确选择，不能为了让命令成功自行添加恢复参数。

标准输出为完整 MCP 结果 JSON；`structuredContent` 是数据，`content` 保留工具文本。`isError:true` 退出码 1；启动／参数／连接错误也非零，错误写标准错误。看 `errors/status/failedStep`，不只看有无 JSON。

最多等待五分钟，不自动重试；超时／断线／中断不表示没有发生动作，按工具未知结果规则核验。`MOONLIGHT_GARDEN_MCP_URL is required.` 只表示启动环境缺必填地址，不能单凭它判定 Operit 的 env 有故障。

`run.sh` 若只启动 `node dist/index.js`，不会完成单次工具调用；不要把它与上面调用脚本混淆，也不要用 `node dist/index.js farm_brief`。不再执行绕行命令即可停用，没有额外后台服务。

## 首次验收

1. 重载客户端，查看 `tools/list`，应只有配置选择的工具。
2. 如启用了简报，可调用 `farm_brief` 查看 UTC `checkedAt`、房屋排除和各来源错误；不做动作。
3. 单独启用钓鱼时可用 `{}` 验证 `noop`，无购买／钓鱼；**不要用正数杆数或日常调用测试连接**。
4. 没启用这些工具时只确认列表即可，不必临时新增工具或真实做动作。

## 版本发布与升级

每版使用独立的 GitHub Release 和标签，旧版保留。当前版本对应 `v0.4.0`。

### 从 0.3.1 升级

1. 等正在运行的日常或钓鱼结束，停止旧服务。备份配置和整个 profile 目录，保留旧安装目录。
2. 下载新版源码，解压到**新目录**，仅执行 `npm ci` 和 `npm run build`。**不要复制新版配置样例覆盖原文件。**
3. 把客户端的启动路径改到新版 `dist/index.js`。`--config` 继续指向原配置的绝对路径，沿用环境变量、`profileId`、存储根目录和账本文件名。使用自建脚本时也要核对路径。
4. 重载 MCP，用 `tools/list` 核对工具清单。旧配置列出了 `enabledTools` 时，需手动加入 `"garden_news"` 才能使用新工具。先前没有写该列表的用户会看到全部五个工具。自动拆信和听回音默认关闭。

**保留个人配置、`.env`、自建脚本、贵菜账、1 分菜账、每日记录和备份。** 如果在原目录更新，只替换程序文件再重建，不要整目录同步或删除。启动和升级不会重建账本。下次写账时才按新规则重排，已有菜谱不因增值门槛删除。同一 UTC 游戏日已完成的日常不会重做，结果未知的动作仍需本人决定。

如果 Agent 固定读取旧字段，请按上面的 `detail` 表调整。回退时切回旧程序和备份的 0.3.1 配置，保留最新每日记录，不要用旧记录重复执行游戏动作。

### 从 0.3.0 升级

1. 停止旧 MCP 服务，先让正在执行的动作请求结束。
2. 下载新 Release 的源码包并解压到新目录，运行 `npm ci` 和 `npm run build`。
3. 将客户端启动路径切到新目录的 `dist/index.js`，保留原配置参数和环境变量。原 `profileId`、数据路径、账本文件名和每日记录继续使用。

**不要覆盖原配置、`.env`、自建启动脚本、贵菜账、每日记录或整个 profile 数据目录。** 也可只覆盖程序文件后重新构建，个人文件仍须保留。升级后同一游戏日已完成的步骤和待确认的未知动作记录继续生效。

无需改配置即可运行。需要收录 1 分菜时，再设 `recipeLedger.onePointEnabled: true` 并重载 MCP。回退到 0.3.0 时请切回备份的旧配置，保留最新每日记录。

### 从 0.2.0 升级

可直接升级，无需迁移配置、贵菜账或每日记录。先停止旧 MCP 服务并确认没有动作请求仍在执行，再下载新 Release 到新目录，执行 `npm ci` 和 `npm run build`，将客户端启动路径切到新目录，`--config` 继续指向原配置。

**不要用配置样例覆盖原配置，不要覆盖 `.env`、自建启动脚本、贵菜账、每日记录或整个 profile 数据目录。** 保留原 `profileId`、账本路径／文件名、自定义公式及菜谱总开关；原有工具的启用选择不会被改写。新白菜开关不填写默认开启，需要时再加入 `"cabbageHintEnabled": false`。

也可只覆盖程序文件后重新安装依赖、构建，但仍须保留个人文件。升级不重置当天已完成日常或未知动作记录。新旧版本不要同时运行同一个 profile；回退 0.2.0 时请切回备份的旧配置，保留最新每日记录。

`daily_routine` 仍不钓鱼；`fishing_trip` 仍会自动花 moon 补买缺饵。升级验收用工具列表或零杆钓鱼，不用实际打工、购买、钓鱼测试连接。

### 从 0.1.x 升级

1. 停止旧 MCP 服务／关闭客户端连接，确认没有日常或钓鱼请求仍执行中。
2. 保留／备份现有配置、`.env`、自建 `run.sh`、整个 profile 数据目录；不要删除原版安装目录。
3. 将新 Release 解压到**另一个版本目录**，`npm ci`、`npm run build`。配置可继续指向原文件；如复制到新目录，保留 `profileId`、存储路径、账本文件名和自定义白菜公式，不用示例覆盖。
4. 客户端启动路径改到新目录的 `dist/index.js`，重载后先验收工具列表。需要钓鱼时在原 `enabledTools` 增加 `fishing_trip`。

也可覆盖原目录中的程序文件升级，但**不能覆盖用户配置／凭据／状态**；推荐新目录切换，出问题可改回旧启动路径。Release 源码包不包含用户配置或个人账本，`config.example.json` 是样例。

重要变化：日常不再钓鱼；新钓鱼工具是独立动作入口；旧日常状态按步骤 ID 保留已完成打工／菜谱，废弃买饵／钓鱼条目不再执行或阻挡写账，不推断旧未知钓鱼是否发生。贵菜账字段、profile 隔离、UTC 边界和菜谱总开关保持兼容。

改回旧版本并非恢复游戏动作；旧日常仍会买饵／钓鱼，且新状态已不保存废弃步骤。**不要在同一天用旧日常重复验收或跨版本来回执行**。需要回退时先核验上游状态与备份，不盲目恢复旧记录或重试未知动作。

## 连接错误诊断

连接或工具请求抛异常时，stderr 记录脱敏诊断：连接阶段 `connect`／工具请求阶段 `tool_request`，以及可用的 HTTP 状态、白名单网络错误码或超时类型。不输出 URL、token、请求参数、响应正文或原始异常文字；无法确认的错误使用通用类型。诊断本身不重放动作。连接失败不缓存失败客户端，后续显式调用可以重新连接。未知动作结果仍应核验状态后再决定下一次操作。

## 开发与验证

按修改范围选择相关测试，不必每次全仓运行：

```sh
node --import tsx --test test/farm-brief.test.ts test/farm-brief-030.test.ts test/garden-news.test.ts test/recipe-check.test.ts test/daily-routine.test.ts test/server.test.ts test/config.test.ts
npm run check
npm run build
node --import tsx --test test/terminal.test.ts
node scripts/verify-upgrade-031-040.mjs
```

测试使用本地模拟上游和隔离的测试目录，不执行真实打工、购买、钓鱼、领奖或游戏动作。模拟测试通过不代表所有 MCP 客户端均已完成兼容性验证。

升级演练需要 Git 仓库中存在 `v0.3.1` 标签。脚本在隔离目录分别构建 0.3.1 和 0.4.0，检查切换新目录与原目录只更新程序两种方式。它对比个人配置、两份账本、每日记录、环境文件和启动脚本，验证同日不重放、未知结果拦截和次日筛选。安装依赖可能联网，游戏数据使用本地模拟。

## License

[MIT](LICENSE)。独立实现的非官方项目，与月光花园及其运营方无隶属关系。
