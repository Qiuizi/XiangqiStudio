<div align="center">
  <img src="public/xiangqi.svg" width="64" height="64" alt="CEL 标志">
  <h1>CEL · Chess Engine Lab</h1>
  <p><strong>四种棋，一个开源引擎工作台。</strong></p>
  <p>
    <a href="https://qiuizi.github.io/CEL/play/"><strong>在线试玩</strong></a> ·
    <a href="https://qiuizi.github.io/CEL/">项目官网</a> ·
    <a href="docs/getting-started.md">运行桌面版</a> ·
    <a href="docs/engine-setup.md">引擎配置</a>
  </p>
</div>

<p align="center">
  <a href="https://qiuizi.github.io/CEL/play/?game=chess">
    <img src="docs/images/launch/chess.webp" width="880" alt="CEL 网页实拍：国际象棋棋盘、Stockfish 候选走法和棋谱">
  </a>
</p>

CEL 把中国象棋、国际象棋、五子棋和围棋放进同一个应用。浏览器不需要账号或 API Key；桌面版可按棋种接入专用引擎。

## 试玩与引擎

| 棋种 | 网页版 | 桌面版可用的专用引擎 |
| :--- | :--- | :--- |
| [中国象棋](https://qiuizi.github.io/CEL/play/?game=xiangqi) | 内置人机、候选走法与变化线、复盘、残局 | **Pikafish**：人机和多变化线分析 |
| [国际象棋](https://qiuizi.github.io/CEL/play/?game=chess) | **Stockfish.js** 人机和局面分析、PGN 导出 | **Stockfish**：可选本地程序做人机，局面分析仍用内置 Stockfish.js |
| [五子棋](https://qiuizi.github.io/CEL/play/?game=gomoku) | 15 路自由规则、内置人机与候选落点 | **Rapfi**：人机或推荐一手 |
| [围棋](https://qiuizi.github.io/CEL/play/?game=go) | 9／13／19 路、内置人机、候选落点和终局面积计分 | **KataGo**：人机、行棋方胜率、访问数和预计领先 |

五子棋和围棋的网页版内置分析显示**启发分**，不是胜率。公开网页不预装 Rapfi 或 KataGo；[引擎配置](docs/engine-setup.md)列出了各自所需的程序、模型和设置位置。

## 选择版本

- **直接玩：** 打开[网页棋馆](https://qiuizi.github.io/CEL/play/)，选棋种即可开始。
- **用原生引擎：** 按[桌面启动指南](docs/getting-started.md#从源码运行桌面版)克隆并运行当前源码，再[配置引擎](docs/engine-setup.md#桌面版)。
- **找旧安装包：** [Windows v1.0.0](https://github.com/Qiuizi/CEL/releases/tag/v1.0.0) 以 Xiangqi Studio 名称发布，只含旧版中国象棋。四棋种版目前没有新的安装包。

## 项目文档

[开始使用](docs/getting-started.md) · [引擎接入](docs/engine-setup.md) · [开发与部署](docs/README.md) · [贡献指南](CONTRIBUTING.md) · [变更记录](CHANGELOG.md)

应用采用 Vue 3、TypeScript 和 Tauri 2（Rust）。网页分析在浏览器内执行，原生引擎在桌面端运行。CEL 采用 [GPL-3.0](https://spdx.org/licenses/GPL-3.0-only.html)；引擎和模型遵循各自的许可，见[第三方许可与来源](docs/engine-setup.md#许可与来源)。
