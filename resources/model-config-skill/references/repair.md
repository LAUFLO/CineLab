# 本地适配器修复手册

当设置页显示适配器 `error` / `disabled`，或用户说「插件坏了」「让 Agent 修复」时，按本文件处理。

## 1. 先读证据

1. `<userData>/adapters/<id>/repair-request.json`：错误、最近日志、manifest、模型列表。
2. 设置页状态：`error` 表示加载/运行失败，`disabled` 表示 60 秒内连续崩溃 3 次。
3. 目录文件：`manifest.json`、`models.json`、`adapter.ts` / `template.json`。
4. 日志已脱敏；不要向用户索取 API Key，也不要尝试还原。

没有错误或日志依据时，不要假装修复。

## 2. 常见问题

| 现象 | 检查 |
|---|---|
| `adapterBuildFailed` | `adapter.ts` 语法、import 路径、`node_modules` 是否安装 |
| `adapterMissingGenerate` | 是否导出 `generate(input, ctx)` |
| `adapterNotFound` / 目录不加载 | `manifest.id` 是否等于目录名；manifest 是否合法 JSON |
| `declarativeAdapterInvalid` | `provider.baseUrl` 是否为空；`models` 是否为空 |
| `template` 加载失败 | `template.json` 是否包含 `submit` / `poll`；路径是否以 `/` 开头 |
| 连续崩溃禁用 | 修代码；保存后 hash 变化会自动恢复 |
| 请求一直 pending | `poll.resultPath` / `taskIdPath` 是否与响应一致 |
| 结果 401/403 | 结果 URL 是代理接口；配置 `poll.resultBaseUrl`（相对路径常用 `{{provider.origin}}`），需要鉴权时开启 `poll.resultAuth: true` |

## 3. 修改规则

- 只改 `<userData>/adapters/<id>/` 内的文件。
- 保持 `manifest.id` 与目录名一致。
- 不要改内置预设，不要写 `models.json` 的 Key 字段。
- 声明式 `config` / `template` 不需要 `adapter.ts`。
- 保存后 App 500ms debounce 热加载；`disabled` 状态在文件 hash 变化后自动恢复。
- 不要要求用户回滚版本；当前策略是 Agent 直接修复。

## 4. 修完汇报

- 改了哪些文件；
- 错误原因；
- 下次加载/请求的预期结果；
- 还需要用户确认的外部条件（例如 Key、公网存储、账号权限）。

不要自动发起付费生成来验证修复；先让用户用「免费测试」或请求预览确认。
