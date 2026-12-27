# 阿里云余额与 Token 活跃度 · DSH 设置页插件

在 DeepSeek Harness 的「设置」里增加一个 **阿里云余额** 页面，打开就能看到：

- **学生代金券剩余**：当前可用代金券的剩余金额、总额、已用金额、张数、最近到期日；
- **账户可用余额**：阿里云 `QueryAccountBalance` 返回的 `AvailableAmount`。
- **活跃度热力图（全部 API）**：按北京时间汇总本机 DSH 会话中每天已结算的模型调用，一次只显示一个月的月历，默认本月，可用左右箭头切换历史月份、一键回到本月。DeepSeek 官方 API 和第三方 API 都计入，颜色深浅表示当天 Token 活跃度；鼠标停在日期色块上可以看到日期、当日总量和调用次数。
- **第三方 Token 用量与估算费用**：只看第三方 API（例如阿里云百炼、Qwen Token Plan），分别显示**今日**和**有记录以来的累计** Token、分项（未缓存输入 / 缓存读取 / 缓存写入 / 输出）和估算人民币费用。**它不依赖 AccessKey，即使尚未配置阿里云密钥也会显示；估算不是阿里云账单，也不会扣减代金券或免费额度。**

页面位置紧跟在原生「账户」页之后。原生余额卡片内部没有对外插槽，所以本插件采用独立设置页，而不是改写 DSH 内置组件。

## 它如何工作

1. 在阿里云 RAM 创建一个**专用只读用户**，勾选「OpenAPI 调用访问」得到 AccessKey。
2. 给用户授予 `AliyunBSSReadOnlyAccess`（或至少 `bss:DescribeCoupon` 与 `bss:DescribeAcccount`）。
3. 在 DSH 设置 →「阿里云余额」里粘贴 AccessKey ID / Secret，点「验证并保存」。

- 密钥写入 **DSH 自己的凭据库**（`ALIBABA_CLOUD_ACCESS_KEY_ID` / `ALIBABA_CLOUD_ACCESS_KEY_SECRET`），也可以在 DSH 已有同名环境变量时直接读取。
- 阿里云 OpenAPI 请求只在 **本机 Host 后端**签名和发出，浏览器端永远拿不到完整密钥。
- 只调用两个只读接口，不写任何云资源。
- 余额与代金券成功结果缓存 60 秒；手动「刷新」会绕过缓存。刷新失败时保留上次成功结果并明确标注为旧数据。
- 同一会话里每 5 分钟静默刷新一次（页面可见时）。
- Token 用量直接读取 DSH 的本机 `sessionQuery` 服务，不读取或保存提示词、回复或工具输出，只汇总已结算调用的数字计数、供应商与模型标识及时间。一次扫描同时得到全部供应商的每日活跃度和第三方 API 的今日/累计用量；统计结果缓存 15 秒，页面可见时每 60 秒刷新；手动「刷新」也会绕过缓存。

## 两个统计口径（分开显示）

| 展示区域 | 包含哪些 API | 展示哪些指标 |
| --- | --- | --- |
| **活跃度热力图** | **全部**：DeepSeek 官方 API + 所有第三方 API | 单月月历（默认本月，可切换）；所选月份每天的 Token 总量、调用次数、活跃天数、合计及总调用次数；不区分供应商着色 |
| **第三方 Token 用量** | **排除 DeepSeek 官方 API**；例如 `ali`、`qwen-token-plan-cn` 等 | 今日 Token 与估算费用、全部历史累计 Token 与估算费用、今日各第三方模型明细 |

在 DSH 的会话记录里，DeepSeek 官方登录/官方账户供应商标识是 `deepseek-account`；官方 API 的 Token 在你的 DeepSeek 官网已经能看，所以这里不重复显示在数字面板里。但它每天的调用仍然让热力图对应日期变深。其他供应商的 Token 会进入第三方数字面板；如果某个第三方模型不在下面内置的价格簿里，它的 Token **照常计入**，只是不估算其费用。

## 活跃度热力图怎么读

- 版面是周一到周日七列的月历，每个日期上方是日号、下方是色块。**当前月**只画到北京时间今天，未来日期不占位；**历史月份**显示整月。今天的日号和色块有强调描边。下方从浅灰到深橙表示当天活跃度从低到高。
- 卡片右上角是 `‹` / `›` 月份切换按钮，中间显示所选年月；只有选中历史月份时才出现「回到本月」。到最早可显示的月份后 `‹` 变灰，在当前月时 `›` 变灰。切换只在浏览器里换一份已有的月度数据，**不会重新读取会话、调用阿里云或增加费用**；到期刷新后会停留在仍然存在的所选月份。
- **颜色按所选月份内当天 Token 总量分级**，不是按调用次数，也不是跨月统一标尺。先把这个月有正 Token 用量的日期从少到多排列，再用 25% / 50% / 75% 分位点分为 1–4 级；没有调用或 Token 为零的日期是灰色 0 级。整个月只有一个活跃日时，它直接显示最高级 4。因此不同月份之间颜色只能各自在本月内比较，不能直接跨月比深浅。
- 热力图统计全部供应商；因此某天可能数字面板里的“今日第三方 Token”很小甚至为零，但热力图上当天仍有颜色，因为那天用了 DeepSeek 官方 API。顶部「活跃 N 天 / 合计 X tokens / N 次模型调用」也只描述当前选中的这个月。
- 鼠标停在日期上会看到 `日期 · 当日总 Token（M） · 当日调用次数`；没有 Token 用量的日期显示“无调用记录”。一个还没有任何已结算调用的月份仍可正常翻阅，月历全部为灰色并提示“这个月还没有已结算的模型调用”。
- 可翻阅范围从本机最早有正 Token 用量的月份到当前月，最多保留最近 120 个月（含间隔中的空月份）；如果还没有任何已结算调用，就只显示当前月。这个范围只影响热力图，不会截断第三方面板的累计数字：更早的第三方 Token 仍会出现在累计总量里。

## 第三方 Token 用量与费用口径

- 「今日」是 UTC+8（北京时间）的自然日。覆盖 DSH 当前能列出的所有本机会话；同一回合同一步骤的流式用量只保留最终替换值，重试则按 DSH 的结算事件另行统计，继承自父会话的历史不重复计费。
- **累计**覆盖本机仍能读到的全部历史会话（不限于热力图保留的 120 个月），从第一条有第三方 Token 的日期累加到今天。`活跃天数` 只计至少有一次第三方正 Token 用量的自然日；被排除的官方调用不会贡献第三方活跃天数。
- 只有报告了正 Token 数量的已结算记录才计为一次模型调用。没有 Token 的结算空记录不会创建空的/未知模型行，也不会把某天染上颜色。
- Token 计数来自模型供应商在调用结算时返回的 usage，不是本地字符数估算。`未缓存输入 / 缓存读取 / 缓存写入 / 输出` 分项显示，总量为四项之和。
- 界面上的 Token 数量统一以 **M（百万）** 为单位显示，保留最多 4 位有效数字（例如 `12.37M`）；这只是显示单位，底层统计仍使用精确整数。
- 目前收录的公开原价来自 [阿里云百炼 deepseek-v4.1-flash 文档](https://help.aliyun.com/zh/model-studio/deepseek-v4-1-flash)，2026-12-20 核对。华北2（北京）每百万 tokens：未缓存输入闲时 ¥1 / 忙时 ¥2，输出闲时 ¥4 / 忙时 ¥8，缓存命中闲时 ¥0.02 / 忙时 ¥0.04。
- 忙时为 UTC+8 周一至周五 09:00–12:00、14:00–18:00，其余为闲时；按调用事件时间估算。周末按闲时，但**未内置中国法定节假日与调休日历**，也未按新加坡等其他地域或账号专属折扣调价。
- **费用是公开列表原价估算，不是实际扣款**。代金券抵扣、免费额度、限时优惠与后付费账单可能使实际扣款不同；真实扣款以阿里云百炼控制台账单为准。当前公开价只收录百炼的三个 DeepSeek V4.1 Flash 路由；其他第三方模型（例如 Qwen Token Plan 的订阅内模型）仍计入 Token 总量，其费用不计入金额。今日费用只要有一个当日调用未收录就标记「今日估算费用（部分未收录）」；累计同理标记「累计估算费用（部分未收录）」。今日明细里未收录的模型会标注「未收录价格」；接口的 `fee.unpriced` 保留相应供应商/模型标识供排查。没有未收录模型时显示「公开原价」。

## 需要的两个接口

| 页面显示 | 阿里云 Action | API 版本 | 只读权限 |
| --- | --- | --- | --- |
| 学生代金券剩余 | `DescribeCoupon`（`CurrentPage=1, PageSize=100`，不带 `Status` 过滤） | `2023-09-30` | `bss:DescribeCoupon` |
| 账户可用余额 | `QueryAccountBalance` | `2017-12-14` | `bss:DescribeAcccount`（阿里云文档中的拼写） |

> `AvailableAmount` 是可用额度（可能包含信用额度等因素），和上面的代金券剩余是两个口径，页面会分开显示。

## 安装

本包已按 DSH 插件格式打包（Host 为 ESM，浏览器端为 `__ModuleLoader__.load` 懒加载 CJS），并已安装、热加载到本机 DeepSeek Harness 的 `desktop` profile。直接打开 **设置 → 阿里云余额** 即可；如果侧栏没有出现新条目，完全退出并重新打开 DeepSeek Harness。

本机安装位置：

- profile：`%USERPROFILE%\.dsh\profiles\desktop\package.json`
- 依赖：`dsh-aliyun-coupon-balance: file:D:/Deepseeek/aliyun-coupon-balance`
- 链接：profile 的 `node_modules\dsh-aliyun-coupon-balance` 指向本目录的目录联接（Junction）
- 锁文件：profile 的 `pnpm-lock.yaml` 已包含本插件的本地依赖记录

由于本机在线解析 profile 中原有的远程插件时卡住，本次采用**离线本地链接**安装。不要对这个 profile 直接运行 `pnpm add` 或完整 `pnpm install`；只需要校验锁文件时，可在 profile 目录运行：

```powershell
pnpm install --lockfile-only --offline --frozen-lockfile --ignore-scripts
```

如果目标机器上的目录不同，需要把 profile `package.json` 的 `dependencies` 和 `dsh.profile.bundles` 加上本插件、创建对应 Junction，并让锁文件包含该 `file:` 依赖后重启 DSH。不要使用不存在的 `DSH_NODE_EXECUTABLE` / `dsh plugin` 命令。

### 停用或卸载

1. 先在设置页点「设置 → 移除已保存的 AccessKey」，清除凭据库中的两项密钥。
2. 从 profile 的 `dsh.profile.bundles` 移除 `dsh-aliyun-coupon-balance`，再从 `dependencies` 移除对应 `file:` 项。
3. 删除 profile 的 `node_modules\dsh-aliyun-coupon-balance` 目录联接（只删链接，不会删本目录源码），并重启 DSH。

安装前的 profile 备份保留在 [.backup/profile-before-install](.backup/profile-before-install)。恢复备份时不要覆盖之后产生的其他配置改动。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 提示「这看起来是模型平台的 API Key（sk-…）」 | 模型 API Key 不能查阿里云 BSS；请到 RAM 控制台创建 AccessKey（通常 `LTAI` 开头）。 |
| 403 / 缺少 `bss:DescribeCoupon` | 给该 RAM 用户添加 `AliyunBSSReadOnlyAccess`，或单独补 `bss:DescribeCoupon`。 |
| 403 / 缺少 `bss:DescribeAcccount` | 同一只读策略即可；这是阿里云文档里的拼写，不是本插件笔误。 |
| 只显示一项、另一项报错 | 两个接口独立查询，允许部分成功；警告里会写明是哪一项失败。 |
| 显示「正在显示上次读取的结果」 | 本次刷新失败（网络/代理/上游），页面保留了上次成功结果。 |
| 无法连接 `business.aliyuncs.com` | 检查系统代理、防火墙或稍后重试。 |
| AccessKey 泄露 | 立即到 RAM 控制台禁用并删除该 AccessKey，重新创建一个只读专用的。 |

## 开发与测试

使用 DSH 自带的 Node（本机无需单独安装 Node.js）：

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'
& "$env:DSH_NODE_EXECUTABLE" "D:\Deepseeek\aliyun-coupon-balance\test\host.test.mjs"
& "$env:DSH_NODE_EXECUTABLE" "D:\Deepseeek\aliyun-coupon-balance\test\client.test.mjs"
& "$env:DSH_NODE_EXECUTABLE" "D:\Deepseeek\aliyun-coupon-balance\test\usage.test.mjs"
```

Host 测试覆盖：ACS3-HMAC-SHA256 签名对比、金额/状态归一化、凭据保存与清除、缓存、上游断线时保留旧值，以及混合供应商下热力图与第三方数字的分离。用量测试覆盖北京时间日界线、忙闲时价格、流式替换与重试、继承事件去重、单月月历对齐（当前月截至今天、历史月完整）、逐月分位着色、空月份、保留上限、官方 API 排除及零 Token 记录过滤。浏览器测试覆盖设置页注册、加载、刷新、热力图日期与提示、上月/下月/最早月边界/回到本月、切月不发请求、空月份显示、第三方今日/累计卡片和部分未收录标签。测试全部使用假凭据、假会话与假上游，不产生真实阿里云请求。

## 许可

本项目为 MIT。签名与字段口径参考了 MIT 开源的 [tacotuesday22/dsh-aliyun-coupon-api](https://github.com/tacotuesday22/dsh-aliyun-coupon-api)，详见 `THIRD_PARTY_NOTICES.md`。
