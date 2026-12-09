# 贡献指南

[报告缺陷或提出建议](https://github.com/Qiuizi/CEL/issues/new/choose) · [开发与部署](docs/README.md)

## 报告问题

先确认问题发生在 **在线网页、当前桌面源码，还是历史安装包**。提交时写清棋种、对局模式和引擎来源；如果能在某个局面稳定复现，附 FEN、PGN 或最短落子序列。引擎问题请注明程序版本、Web 或原生通道、完整报错，并删去日志里的账号、令牌和私人路径。

## 提交改动

1. 从最新 `main` 建分支。每个 PR 聚焦一件事，说明改动前后的行为。
2. 使用 Node.js 24、pnpm 11.9.0；桌面开发另需 [Tauri 2 工具链](https://v2.tauri.app/start/prerequisites/)。
3. 按改动范围运行测试，并把**实际跑过的命令、平台与结果**写进 PR。界面改动附截图；棋规或引擎改动附可复现局面和预期。
4. 如果更新了网页功能，同步重建 [Pages 棋馆产物](docs/README.md#更新-github-pages)。不要把下载的模型、未授权资源或本地构建缓存提交上来。

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

全量测试含运行 Windows Pikafish 可执行文件的用例，以 Windows CI 为准。没有 Windows 环境时可用 `pnpm exec vitest run tests/<相关测试文件>.test.ts` 跑针对性测试，并在 PR 说明没有覆盖的原生路径。纯文档改动至少检查链接、截图和命令是否与当前版本一致。
