# 宣纸棋馆 · 四棋种

- 顶栏在中国象棋、国际象棋、五子棋、围棋之间切换。中国象棋保留对战、棋谱复盘、残局研究及皮卡鱼入口；国际象棋保留标准规则、同屏、PGN 导出和桌面 Stockfish 入口。
- 五子棋：15×15 自由规则，黑先，不设禁手，连五或更多获胜。同屏和内置人机均可离线玩。
- 围棋：默认 9 路，可选 13/19 路。黑先、提子、禁自杀、全局同形禁着；连续两次停着后进入结果核对。点击可临时标记或恢复整组死子，再确认面积计分（白贴 7.5）；不自动裁定死活。
- 两个新增棋种各保留当前窗口会话，切换棋种不清盘。关闭或刷新窗口不保存棋局；暂未提供棋谱文件导出。方向键在棋盘上移动焦点，Enter / 空格落子。人机模式玩家执黑，悔棋原则上返回上一手玩家落子前。
- 新棋种的人机在 Web Worker 中使用本地启发式，无账号、网络 API、下载依赖；适合入门练习，并非 Rapfi 或 KataGo。后续如接外部引擎，可以在 `stoneBot.worker.ts` 之外建立对应协议适配层，避免更改规则层。
- 网页可同屏玩中国象棋、国际象棋，及体验新增棋种同屏/内置人机。皮卡鱼与 Stockfish 的进程接口仍依赖桌面 Tauri 环境。

## 验证

`pnpm build` 检查 Vue/TS 与生产构建。运行 `pnpm exec vitest run tests/go.test.ts tests/gomoku.test.ts tests/western_chess.test.ts` 验证规则。原仓库的 Pikafish 系统测试需在 Windows 上运行其 .exe。

启动构建后的静态站点后，可以通过 Playwright 运行 `node tools/verify-stone-games.cjs` 和 `node tools/verify-chess-layout.cjs`。脚本使用 `PLAYWRIGHT_MODULE`（默认 playwright）、`CHROMIUM_PATH`（可选）、`PREVIEW_URL`（默认 http://127.0.0.1:4173/）和 `SCREENSHOT_DIR`（可选）。
