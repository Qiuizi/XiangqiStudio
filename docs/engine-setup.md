# 引擎与分析

| 棋种 | GitHub Pages / 手机浏览器 | 新版桌面源码 |
| --- | --- | --- |
| 中国象棋 | 点「AI 分析 → 开始分析」。Web Worker 用本应用棋规做有预算的多层搜索，显示候选、分数、深度、后续走法与棋盘箭头；不是 Pikafish，也可在「开局设置」中选作人机对手。 | 原生 Pikafish。齿轮 → 中国象棋「引擎设置」可配置或重启。 |
| 国际象棋 | 点「分析局面」。真正的 [Stockfish.js 19.0.1 Lite WASM](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.1)，首次调用从本站加载约 1.9 MB 的资源，可同屏或人机，不需要 API Key。 | 同样可以用内置 WASM；也支持填写原生 Stockfish 路径用于人机走棋。 |
| 五子棋 | 点「分析局面」给出内置搜索的候选排序，数字是启发分。公网站点没预装约 40 MB 的 Rapfi 网页数据。 | 从[官方 Rapfi Releases](https://github.com/dotb1ue/rapfi/releases/latest)下载适合系统的安装包，完整解压；在「引擎 → Rapfi」填写程序的绝对路径。它可选人机或返回一个推荐点，Piskvork 路径不编造胜率。 |
| 围棋 | 点「分析局面」给出候选落子和启发分，不显示伪造胜率。 | 下载 [KataGo 官方发布包](https://github.com/lightvector/KataGo/releases/tag/v1.18.1)（仅 CPU 可选 Eigen 版）和[模型](https://katagotraining.org/networks/)，填写程序、模型（.bin.gz 或 .txt.gz）、分析配置（解压包中的 analysis_example.cfg）。可运行人机，或用 JSON Analysis API 返回当前行棋方的胜率、访问数和预计领先。 |

新版本没有上传新的 Windows 安装包。上面的桌面引擎需要从更新后的源码启动桌面版；先安装 Tauri 所需工具链，再执行 `pnpm install --frozen-lockfile`、`pnpm tauri dev`。程序和模型请使用自己从官方来源下载并信任的文件。资源未安装时仍可玩网页。

## 可选：自行在静态站托管 Rapfi

Repo 不自动下载第三方大文件。若自行部署，从 [Rapfi 单线程 WASM v0.1.0](https://github.com/brianhliou/rapfi-wasm/releases/tag/v0.1.0)取得下面三个原始文件，核对上游 SHA256SUMS，再放入 `public/engines/rapfi/`：

- `rapfi-single-simd128.js`
- `rapfi-single-simd128.wasm`
- `rapfi-single-simd128.data`

按相同目录构建部署后，在五子棋的「引擎 → 自托管 Rapfi」检查，成功才显示 Rapfi 选项。分发时应保留 GPL-3.0 引擎许可证、CC0 模型说明，并同时提供[对应的 Rapfi 源码](https://github.com/dotb1ue/rapfi/tree/1387d11312190ec66665d361ff07a7c70221b78a)与[构建方式](https://github.com/brianhliou/rapfi-wasm/tree/v0.1.0)。未安装的正式 GitHub Pages 默认使用内置分析与对手。

Stockfish.js 的许可、源代码、模型与校验值见 [SOURCE.txt](../public/engines/stockfish-19-lite-single/SOURCE.txt)。两种网页内置分析不会把棋谱发送给服务器。
