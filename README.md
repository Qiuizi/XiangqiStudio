<div align="center">
  <img src="public/xiangqi.svg" width="64" height="64" alt="CEL 标志">
  <h1>CEL · Chess Engine Lab</h1>
  <p><strong>本地运行的多棋种 AI 引擎桌面软件。</strong></p>
  <p>
    <a href="https://github.com/Qiuizi/CEL/releases/tag/v1.1.0"><strong>下载 Windows 版</strong></a> ·
    <a href="docs/engine-setup.md#桌面版">引擎配置</a> ·
    <a href="https://qiuizi.github.io/CEL/">项目官网</a> ·
    <a href="https://qiuizi.github.io/CEL/play/">网页试玩</a>
  </p>
</div>

**CEL** 是开源桌面软件，把中国象棋、国际象棋、五子棋、围棋和黑白棋的主流高水平 AI 引擎接入同一个工作台。在本机接入 Pikafish、Stockfish、Rapfi、KataGo 或 Egaroucid，按棋种选择人机对弈或局面分析。网页是免安装试玩，不等同于桌面引擎版。

五种棋都可以看局势走势。点图上的一步即可回看，返回当前对局后继续下棋。

Windows 版还可从图片导入当前局面。识图是预览功能，优先支持 CEL 棋盘截图，第三方主题或实拍图可能需要手动录入。

## 桌面引擎

| 棋种 | 桌面版引擎 | 网页试玩 |
| :--- | :--- | :--- |
| [中国象棋](https://qiuizi.github.io/CEL/play/?game=xiangqi) | **Pikafish**：人机与多变化线分析，支持官方最新版及配套 NNUE | 内置人机、候选走法与变化线、复盘、残局 |
| [国际象棋](https://qiuizi.github.io/CEL/play/?game=chess) | **Stockfish 19 原生完整版**：人机与多变化线深度分析 | **Stockfish.js** 人机和局面分析、PGN 导出 |
| [五子棋](https://qiuizi.github.io/CEL/play/?game=gomoku) | **Rapfi**：人机、引擎实算候选线 | 15 路自由规则、内置人机与候选落点 |
| [围棋](https://qiuizi.github.io/CEL/play/?game=go) | **KataGo**：人机、行棋方胜率、访问数和预计领先 | 9／13／19 路、内置人机、候选落点和终局面积计分 |
| [黑白棋](https://qiuizi.github.io/CEL/play/?game=reversi) | **Egaroucid**：本机人机和局面分析，显示预计子差 | 8×8 黑白棋、内置人机、落子提示和走势回看 |

五子棋和围棋的网页版内置分析显示**启发分**，不是胜率。公开网页不预装 Rapfi 或 KataGo；[引擎配置](docs/engine-setup.md)列出了各自所需的程序、模型和设置位置。

黑白棋桌面版使用外置 [Egaroucid for Console](https://www.egaroucid.nyanyan.dev/en/console/)。从[官方发布页](https://github.com/Nyanyan/Egaroucid/releases)获取 Console 版，完整解压后在 CEL 黑白棋页「引擎」中选择 Egaroucid，填入实际的可执行文件路径。网页使用 CEL 内置搜索。

## 选择版本

- **Windows 安装版：** [下载 CEL 1.1.0](https://github.com/Qiuizi/CEL/releases/tag/v1.1.0)，在「设置 → 引擎」接入官方完整版。不需要编译项目。
- **先试玩：** 打开[网页棋馆](https://qiuizi.github.io/CEL/play/)，无需安装或登录。
- **找旧安装包：** [Windows v1.0.0](https://github.com/Qiuizi/CEL/releases/tag/v1.0.0) 以 Xiangqi Studio 名称发布，只含旧版中国象棋。

## 网页试玩界面

<p align="center">
  <a href="https://qiuizi.github.io/CEL/play/?game=chess">
    <img src="docs/images/launch/chess.webp" width="880" alt="CEL 网页实拍：国际象棋棋盘、Stockfish 候选走法和棋谱">
  </a>
</p>

## 项目文档

[开始使用](docs/getting-started.md) · [引擎接入](docs/engine-setup.md) · [开发与部署](docs/README.md) · [贡献指南](CONTRIBUTING.md) · [变更记录](CHANGELOG.md)

应用采用 Vue 3、TypeScript 和 Tauri 2（Rust）。网页分析在浏览器内执行，原生引擎在桌面端运行。CEL 采用 [GPL-3.0](https://spdx.org/licenses/GPL-3.0-only.html)；引擎和模型遵循各自的许可，见[第三方许可与来源](docs/engine-setup.md#许可与来源)。
