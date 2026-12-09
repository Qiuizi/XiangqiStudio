# 国际象棋

[打开棋盘](https://qiuizi.github.io/CEL/play/?game=chess) · [引擎配置](engine-setup.md#国际象棋--stockfish)

## 对局与分析

- **同屏双人：** 两人轮流操作同一个棋盘，可以翻转、悔棋、新开一局、导出 PGN。
- **人机对弈：** 选择「人机对弈（Stockfish，执白）」，无需安装额外程序。桌面默认选择完整原生 Stockfish；也可以明确切到浏览器 Lite 引擎。当前人机模式由你执白。
- **分析当前局面：** 桌面可用原生 Stockfish 做持续多变化线分析，网页使用 Stockfish.js 19.0.1 Lite WASM。正分利白，负分利黑。新走法、悔棋、重开或离开棋盘后会清掉旧分析。

首次调用引擎时从本站加载约 1.9 MB，不发送局面给第三方 API。许可证与对应源码见 [Stockfish.js 告知](../public/engines/stockfish-19-lite-single/SOURCE.txt)。

## 规则覆盖

棋子走法基于 chess.js，包括王车易位、吃过路兵、将杀、逼和与常见子力不足。兵到达底线时可升变为后、车、象或马，支持吃子升变；取消选择不执行该步，悔棋可回到升变前。

- **申请和棋：** 三次重复或 50 回合；也可先声明能使申请条件成立的一步，不执行落子。
- **自动和棋：** 五次重复或 75 回合；如果最后一步将杀，将杀优先。

这是本地对弈工具，不实现正式赛事的计时、摸子规则，也不穷举复杂死局。

## 桌面通道与复测

原生 Stockfish 走独立 UCI 通道，不会替换中国象棋的 Pikafish。原生可调整线程、缓存和搜索时间；分析不会静默回退到网页引擎。完成、取消或超时后关闭该次引擎进程；应手按当前局面校验。资源配置见[引擎指南](engine-setup.md#国际象棋--stockfish)。

开发者可运行：

```bash
pnpm exec vitest run tests/western_chess.test.ts tests/western_chess_rules.test.ts tests/western_chess_stockfish.test.ts
```

浏览器脚本见 [棋盘布局](../tools/verify-chess-layout.cjs)、[升变交互](../tools/verify-western-promotion.cjs)和 [Stockfish WASM](../tools/verify-western-stockfish-web.cjs)。准备好 Playwright 和 Chromium，并通过 `PREVIEW_URL` 指向正在运行的网页入口。
