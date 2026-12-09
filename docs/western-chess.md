# 国际象棋：第一阶段

墨玉版工作台现在可从大厅或顶部进入国际象棋。原有中国象棋对战、复盘和残局路由保留。五子棋、围棋尚未接入。

## 启动

`pnpm install --frozen-lockfile` 后，使用 `pnpm dev` 试玩同屏双人；使用 `pnpm tauri dev` 在桌面端验证 Stockfish 人机模式。规则由 chess.js 实现，支持王车易位、吃过路兵、升变（三种欠升变也可选）及和棋与将杀判断。网页上可走棋、翻转、悔棋并导出 PGN。

## 配置 Stockfish

在 [Stockfish 官方 Releases](https://github.com/official-stockfish/Stockfish/releases) 下载与你电脑相符的压缩包。普通 Intel/AMD Windows 建议先用官方 x86-64 universal 版。解压后进入「国际象棋 → 人机对弈（执白）」，在 Stockfish 路径里填所下载的 .exe 绝对路径。程序不会下载或替你执行任何未指定的文件。引擎独立安装即可，无需 API Key，配置好后可离线使用。

国际象棋使用一条独立的 Rust UCI 通道。初版按请求启动 Stockfish，默认 1 线程、16 MB 哈希、450 ms 搜索时间；完成、取消或超时后关闭，不让它常驻。它不会覆盖中国象棋的 Pikafish 会话；原本的 Pikafish 启动行为没有被这次修改。Stockfish 返回的走法由当前局面重新校验；悔棋或换模式后丢弃旧回复。首版的人机模式只支持用户执白。

## 验收

- `pnpm build` 通过；目标规则与回归测试 42 项通过。
- Chromium 实跑双人对弈、导出 PGN、悔棋、翻转；可返回中国象棋对战、复盘、残局。模拟 Tauri IPC 验证了人机应手、搜索中的悔棋和忽略迟到回复。
- 独立 Rust 通道实测连接了 Linux 官方 Stockfish 19，并完成两次应手；同时做了取消测试。Windows 目标编译检查范围是该通道，不是整个 Tauri 安装包。Windows 桌面上的文件选择、启动和实战仍需真机验收。
- 本补丁不包含 Stockfish 的可执行文件或权重，也未上传到 GitHub。

建议的 Windows 首轮验收：先用同屏走 `e4 e5` 并导出 PGN；再切人机模式，执白走 `e4`，确认黑方合法应手；点击悔棋后从白方重新走；最后进中国象棋检查皮卡鱼仍可正常工作。

## 棋盘与导航修正

原棋盘只固定了 8 列，行由子内容隐式决定，导致有棋子的行变高。本版让独立网格填满正方形外框，固定 8 个等高行和 8 个等宽列；棋子改用同一个 viewBox 的 SVG。顶部只显示已实现的棋种，中国象棋的对战、复盘和残局移入二级导航。

在 Chromium 的 1280×860、1024×720 和 412×892 视口，分别量了初始、吃子、翻转和悔棋四种状态下的全部 64 格。桌面两个视口各格宽高完全相等；窄视口最大差为 0.015625 CSS 像素（子像素舍入）。PGN 导出和中国象棋三个二级入口同时通过。

可选浏览器复测：在准备好 Playwright 和 Chromium 的环境启动 `pnpm preview`，再运行 `node tools/verify-chess-layout.cjs`。可通过 `PLAYWRIGHT_MODULE` 指定模块路径、`CHROMIUM_PATH` 指定浏览器、`PREVIEW_URL` 指定服务地址。
