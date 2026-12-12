# CEL 文档

| 目的 | 去哪里 |
| :--- | :--- |
| 第一局、网页分析、源码启动、历史安装包 | [开始使用](getting-started.md) |
| 配置 Pikafish、Stockfish、Rapfi、KataGo 或 Egaroucid | [引擎配置](engine-setup.md) |
| 终极井字棋规则、内置 Ninefold 与验证方法 | [终极井字棋](ultimate.md) |
| 国际象棋规则与实现覆盖范围 | [国际象棋说明](western-chess.md) |
| 提报缺陷、提交修改 | [贡献指南](../CONTRIBUTING.md) |
| 了解已发布内容 | [变更记录](../CHANGELOG.md) |

## 代码从哪里开始

| 路径 | 职责 |
| :--- | :--- |
| [`src/views/`](../src/views/) | 棋馆与各棋种工作区 |
| [`src/core/appView.ts`](../src/core/appView.ts) · [`src/components/layout/AppHeader.vue`](../src/components/layout/AppHeader.vue) | 棋种清单和应用顶部导航 |
| [`src/core/`](../src/core/) | 棋规、网页搜索与引擎适配、音效 |
| [`src-tauri/src/`](../src-tauri/src/) | 桌面命令与原生引擎进程 |
| [`tests/`](../tests/) · [`tools/`](../tools/) | 规则、状态、引擎测试与浏览器验收脚本 |
| [`docs/index.html`](index.html) · [`docs/play/`](play/) | 宣传首页源码与网页棋馆构建产物 |

## 更新 GitHub Pages

Pages 从 `main:/docs` 发布。宣传首页由 `docs/index.html`、`site.css`、`site.js` 维护；仅修改宣传页或 Markdown 文档时，不需要重建棋馆。改了游戏前端并希望网页同步上线时，在仓库根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm exec vite build --base=./ --outDir docs/play --emptyOutDir
```

提交源码与重建后的 `docs/play/`。部署后验证 [官网](https://qiuizi.github.io/CEL/) 及 [棋馆](https://qiuizi.github.io/CEL/play/)，并检查六个 `?game=` 入口：`xiangqi`、`chess`、`gomoku`、`go`、`reversi`、`ultimate`。不要手工改带哈希的产物；原生桌面版是独立的构建与发行流程。

## 历史开发资料

[原 Xiangqi Studio 开发记录](DEVELOPMENT.md)、[四棋种网页实现记录](paper-four-games.md)和[后续棋种调研](next-board-games.md)保留当时的界面及结论，不应当作当前安装指南。
