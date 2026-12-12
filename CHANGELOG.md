# 变更记录


## [3.1.0](https://github.com/Qiuizi/CEL/releases/tag/v3.1.0) · 2026-12-12

- Added Ultimate Tic-Tac-Toe as the sixth game (`Alt+6`): open-on-win local boards, first claim locked, free play only when the target is full.
- Bundled CEL's native Rust Ninefold search for Windows. Browser play uses a separate worker. The other five native engines and their model files remain external.
- Added local play, either side against the computer, persistent hints, analysis, undo, match scores, replay, validated JSON records and automatic local resume.

## [3.0.0] - 2026-12-12

- Rebuilt the five-game studio with a game gallery, analysis inspector, and shared replay transport.
- Reworked native process ownership, request cancellation, deadlines, and score units in Rust.
- Kept official engine programs and weights external. Replaced the Windows release guide and product site.

## [2.0.0](https://github.com/Qiuizi/CEL/releases/tag/v2.0.0) · 2026-12-10

- 中国象棋和国际象棋可从历史局面试走，对照实战线，并另存分支，不改写原棋谱。
- 修复分支保存后仍显示未保存提示，以及保存其他分支时可能丢弃无法读取的旧记录的问题。
- 五个棋种的桌面引擎支持一键配置；旧路径失效时会尝试本机已有引擎，验证成功后才启用，不会自动下载。
- 提供 Windows x64 安装包。不内置原生引擎和模型；可在设置中复用已安装的引擎或主动下载。
- 整局 AI 复盘和关键转折点分析暂未包含。


## [1.1.0](https://github.com/Qiuizi/CEL/releases/tag/v1.1.0) · 2026-12-10

- **CEL 品牌**：Xiangqi Studio 项目更名为 CEL（Chess Engine Lab），仓库和官网切换到新地址。
- **五棋种**：新增国际象棋、五子棋、围棋、黑白棋；保留中国象棋对局、复盘和残局研究。
- **网页分析**：国际象棋使用 Stockfish.js；中国象棋有内置搜索，五子棋、围棋和黑白棋提供内置候选分析。
- **桌面引擎**：Pikafish 可接最新版官方程序与配套 NNUE；Stockfish 19 原生完整版可持续多线分析；Rapfi 原生多候选；KataGo 保留官方后端和配置并开放搜索预算；黑白棋可接本机 Egaroucid Console。
- **中国象棋**：桌面走法指引读取实际引擎推荐，网页使用内置搜索；侧栏与复盘、残局界面统一配色。
- **识图预览**：五个棋种都可以从本机图片导入当前局面，支持标四角、修正棋子、翻转和选择行棋方；不会从图片虚构棋谱。
- **项目入口**：更新宣传页、README、网页入门和桌面引擎配置。

体验当前版：[网页版](https://qiuizi.github.io/CEL/play/) · [桌面源码](docs/getting-started.md#从源码运行桌面版)。

## [1.0.0](https://github.com/Qiuizi/CEL/releases/tag/v1.0.0) · 2026-09-27

以 Xiangqi Studio 发布首个 Windows 安装包。包含中国象棋、Pikafish 人机、残局研究、棋谱复盘、MultiPV 分析与引擎配置；不包含其他棋种。
