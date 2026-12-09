# 引擎配置

[开始使用](getting-started.md) · [开发与部署](README.md) · [返回仓库](../README.md)

## 网页版

打开棋种后，直接在棋盘旁启动分析。无需另装引擎或填写 API Key。

| 棋种 | 从哪里开始 | 结果 |
| :--- | :--- | :--- |
| 中国象棋 | 「AI 分析 → 开始分析」 | 内置搜索返回候选走法、评价、深度和变化线，可在棋盘上看箭头；不是 Pikafish |
| 国际象棋 | 「分析当前局面」 | **Stockfish.js 19.0.1 Lite**，给出最多三条候选、深度与白方评价；首次启用加载约 1.9 MB |
| 五子棋 | 「分析局面」 | 内置搜索给出候选点与启发分，不是胜率 |
| 围棋 | 「分析局面」 | 内置分析给出候选点与启发分，不是胜率 |

## 桌面版

以下配置适用于[从当前源码启动的桌面版](getting-started.md#从源码运行桌面版)，不是历史 v1.0.0 安装包。原生引擎只使用本地程序，文件应来自可信的官方发布渠道。

### 中国象棋 · Pikafish

1. Windows 源码带有 Pikafish 程序与 NNUE 模型。用 `pnpm tauri dev` 启动，在「设置 → 中国象棋 → 引擎设置」检查引擎状态和资源。
2. 在中国象棋工作区选择人机，或用「AI 分析」计算多条变化。若状态显示未启动，检查资源并在引擎设置里点「重启引擎」。

### 国际象棋 · Stockfish

1. 从 [Stockfish 官方发行页](https://github.com/official-stockfish/Stockfish/releases)下载适合系统和 CPU 的压缩包，完整解压。
2. 在「对局模式」选「人机对弈（桌面 Stockfish，执白）」，在「Stockfish 可执行文件」填程序绝对路径，例如 `D:\Engines\stockfish.exe`。
3. 执白走一手，确认黑方应手。原生 Stockfish 负责此模式的人机应手；「分析当前局面」仍用内置 Stockfish.js。

### 五子棋 · Rapfi

1. 从 [Rapfi 官方发行页](https://github.com/dotb1ue/rapfi/releases/latest)下载适合系统的压缩包，完整解压并保留附带文件。
2. 在五子棋打开「引擎」，将「分析及人机来源」设为「Rapfi（本地程序）」，填入 Rapfi **程序路径**，不是 ZIP 或文件夹。
3. 点「分析局面」验证推荐落点，或选「本地人机（执黑）」对弈。原生 Rapfi 给出推荐一手，不输出胜率。

### 围棋 · KataGo

1. 从 [KataGo 官方发行页](https://github.com/lightvector/KataGo/releases)下载适配系统的程序。仅用 CPU 可选官方 Eigen 构建。另下载[模型](https://katagotraining.org/networks/)，并准备发行包里的分析配置，如 `analysis_example.cfg`。
2. 打开围棋「引擎」，选「KataGo（本地程序）」，依次填写程序、模型（`.bin.gz` 或 `.txt.gz`）和分析配置（`.cfg`）的绝对路径。
3. 点「分析局面」，确认出现**当前行棋方胜率、访问数、预计领先**。这与网页版内置启发分不是同一个量。

### 没有结果时

先确认是在浏览器还是桌面版，检查当前所选引擎和文件路径。Rapfi 或 KataGo 未配好时，可先切回内置分析。问题能复现的话，把[版本、棋种、引擎来源和最短步骤](../CONTRIBUTING.md#报告问题)一并附上。

## 自托管 Rapfi 网页版

公开试玩站未预装约 40 MB 的 Rapfi 网页引擎数据。自行部署时，从 [Rapfi 单线程 WASM v0.1.0](https://github.com/brianhliou/rapfi-wasm/releases/tag/v0.1.0)取原始文件，核对上游 SHA256SUMS 后放进 `public/engines/rapfi/`：

- `rapfi-single-simd128.js`
- `rapfi-single-simd128.wasm`
- `rapfi-single-simd128.data`

重新构建部署后，在五子棋「引擎 → 自托管 Rapfi」点「检查本站是否安装 Rapfi」。通过后才出现「Rapfi（浏览器）」选项。分发应保留 GPL-3.0 引擎许可、CC0 模型说明，并提供[对应源码](https://github.com/dotb1ue/rapfi/tree/1387d11312190ec66665d361ff07a7c70221b78a)与[构建方式](https://github.com/brianhliou/rapfi-wasm/tree/v0.1.0)。

## 许可与来源

- **Pikafish**：[上游项目](https://github.com/official-pikafish/Pikafish) · [随仓引擎及模型许可](../src-tauri/resources/licenses/)。
- **Stockfish.js**：[对应源代码、模型、许可和校验值](../public/engines/stockfish-19-lite-single/SOURCE.txt)。桌面原生 Stockfish 由用户另行下载。
- **Rapfi、KataGo**：原生程序和模型不随项目分发，分别查看 [Rapfi](https://github.com/dotb1ue/rapfi) 与 [KataGo](https://github.com/lightvector/KataGo) 上游说明。
