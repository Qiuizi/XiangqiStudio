# 引擎配置

## Windows：终极井字棋（内置）

按 `Alt+6` 选择[终极井字棋](ultimate.md)，点击「人机」或「AI 提示」直接启动内置 Ninefold。无需下载程序或模型。「设置 → 棋类引擎 → 终极井字棋」可调整默认搜索时间。

## Windows：为其他五种棋一键配置官方引擎（3.1.0）

在「设置 → 棋类引擎」选择棋种。可复用已填写的引擎，或搜索 CEL 管理的目录；否则按钮会显示下载体积。点击后才下载，收到文件后验证官方版本固定的 SHA-256。测试局面返回合法走法后才写入配置；不覆盖坏掉的现有安装，不更改棋谱。

- 推荐程序：Pikafish 2026-09-06、Stockfish 19、Rapfi 250615、KataGo 1.18.1 CPU、Egaroucid Console 7.8.2。
- 围棋使用独立的官方 tf3 网络，不装 CUDA 或驱动。大模型下载和第一次测试可能较慢；如已有可用的 KataGo/GPU 配置，优先验证该配置。
- Pikafish 网络遵循[独立权重条款](https://www.pikafish.com/en/list.html)，软件下载前须确认。安装包不分发该引擎或权重。
- 默认安装到 CEL 的本地应用数据目录；从项目 `engines` 文件夹运行便携版时，可验证并复用同目录或其版本子目录下的官方解压包。手动设置仍可用。
- 不启动下载器后台更新；网络失败、哈希不符或自检失败时保留原偏好。64 位 Windows 之外暂仅支持手动配置。


[开始使用](getting-started.md) · [开发与部署](README.md) · [返回仓库](../README.md)

## 网页版

打开棋种后，直接在棋盘旁启动分析。无需另装引擎或填写 API Key。

| 棋种 | 从哪里开始 | 结果 |
| :--- | :--- | :--- |
| 中国象棋 | 「AI 分析 → 开始分析」 | 内置搜索返回候选走法、评价、深度和变化线，可在棋盘上看箭头；不是 Pikafish |
| 国际象棋 | 「分析当前局面」 | **Stockfish.js 19.0.1 Lite**，给出最多三条候选、深度与白方评价；首次启用加载约 1.9 MB |
| 五子棋 | 「分析局面」 | 内置搜索给出候选点与启发分，不是胜率 |
| 围棋 | 「AI 提示」 | 内置分析给出候选点或提子差，不是 KataGo 胜率 |
| 黑白棋 | 「AI 提示」 | 浏览器本地搜索，显示候选落点和评估，不是 Egaroucid |
| 终极井字棋 | 「人机」「AI 提示」或「分析局面」 | 独立 Worker 搜索，显示候选点与局面分，不是桌面版 Ninefold |

## 桌面版

此处适用于[已安装的 Windows 桌面版](getting-started.md#安装和验证引擎)及源码启动的桌面版。使用官方原生程序与配套权重；桌面没有配置时会提示缺少文件，不会把 Lite 或启发式搜索伪装成原生引擎。

| 棋种 | 推荐下载 | 说明 |
| :--- | :--- | :--- |
| 中国象棋 | [Pikafish 2026-09-06](https://github.com/official-pikafish/Pikafish/releases/tag/Pikafish-2026-09-06) | Windows x86-64 universal，程序与同包 `pikafish.nnue` 配套 |
| 国际象棋 | [官方完整 Stockfish 19](https://github.com/official-stockfish/Stockfish/releases/tag/sf_19) | Windows x86-64 universal 等官方原生构建；不是网页 Stockfish.js Lite |
| 五子棋 | [Rapfi 250615](https://github.com/dotb1ue/rapfi/releases/tag/250615) | 下载 `Rapfi-engine.7z`，保留官方配置和模型文件 |
| 围棋 | [KataGo 1.18.1 原生后端](https://github.com/lightvector/KataGo/releases/tag/v1.18.1) · [1.18.2 CUDA 更新](https://github.com/lightvector/KataGo/releases/tag/v1.18.2) | 1.18.2 只更新 CUDA。Intel 核显可尝试 OpenVINO；CPU 有 Eigen AVX2。不同后端需要相应运行库和驱动 |

### 中国象棋 · Pikafish

1. 解压完整官方包，让对应的 `pikafish.nnue` 和引擎程序放在同一目录。通过设置里的引擎资源选用官方程序，别混用不同版本的权重。
2. 保持等级限制关闭。人机应手按你设的搜索条件运行；分析可以选持续搜索。停止后可以换局，不需要为了追求固定秒数把棋力降级。

### 国际象棋 · Stockfish

1. 在国际象棋的引擎设置填入官方完整 Stockfish 的**可执行文件**路径，例如 `D:\Engines\stockfish.exe`。不要选择压缩包。
2. 原生模式下，人机和「分析当前局面」都走完整 Stockfish。可调整线程、哈希缓存和分析预算；持续搜索可手动停止。轻量引擎只用于网页或手动选用的兼容模式。

### 五子棋 · Rapfi

1. 环境中完整解压官方引擎。在五子棋「引擎」选择「Rapfi（本地程序）」并填写程序绝对路径。
2. 调整每手思考时间后，可用原生 Rapfi 人机或多候选分析。展示的是官方引擎返回的候选、深度、胜率和变化线（若引擎未返回某项就不展示），不是网页启发分。未明确覆盖时沿用官方配置的线程和缓存。

### 围棋 · KataGo

1. 选择硬件对应的官方原生 KataGo，另下载[官方训练网络](https://katagotraining.org/networks/)并准备 `analysis_example.cfg`。强棋力可选官方 [tf3-b11c768 Transformer](https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-tf3-b11c768-s12382M-d6533M.bin.gz)（约 250 MiB）；在 CPU 上会更慢。如果用 [Intel OpenVINO Windows 官方构建](https://github.com/lightvector/KataGo/releases/download/v1.18.1/katago-v1.18.1-onnx-openvino2026.2.1-windows-x64.zip)，按官方说明在配置中设置 `onnxProvider = openvino`；CPU 可选 Eigen AVX2。
2. 围棋「引擎 → KataGo（本地程序）」填程序、网络和分析配置。默认沿用你选择的配置里的线程、模型批次和设备设置，可在 CEL 调整搜索时间与访问数。
3. 点「分析局面」看行棋方胜率、访问数和预计领先；在搜索中可以停止。输入的搜索时间不含首次加载网络的耗时。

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
