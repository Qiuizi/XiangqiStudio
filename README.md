# CEL · Chess Engine Lab

CEL（Chess Engine Lab，原 Xiangqi Studio）是多棋种对弈与引擎分析工作台。支持中国象棋、国际象棋、五子棋和围棋；网页版无需账号。

**[项目官网](https://qiuizi.github.io/CEL/) · [打开棋馆](https://qiuizi.github.io/CEL/play/) · [GitHub Releases](https://github.com/Qiuizi/CEL/releases)**

| 棋种 | 网页 | 桌面扩展 |
| --- | --- | --- |
| 中国象棋 | 同屏、内置人机、复盘、残局、本机搜索分析 | Pikafish 人机与 MultiPV 分析 |
| 国际象棋 | Stockfish 19 Lite 人机与分析、同屏、PGN 导出 | 另可连接本地 Stockfish |
| 五子棋 | 15 路自由规则、内置人机与候选分析 | 可连接本地 Rapfi |
| 围棋 | 9 / 13 / 19 路、内置人机及启发式分析、死子复核与计分 | 可连接本地 KataGo |

![CEL：中国象棋的网页实跑画面](docs/images/paper-xiangqi.webp)

五子棋、围棋人机不需要联网或 API Key。引擎选择与配置见[引擎使用说明](docs/engine-setup.md)。详见[四棋种说明](docs/paper-four-games.md)及[新棋种与公开引擎候选](docs/next-board-games.md)。

## Installation

### Windows x64：当前发行版 v1.0.0

现有安装包以原名 Xiangqi Studio 发布，不包含新版的四棋种功能。要体验 CEL，请使用网页或从源码运行。

1. Download the [Xiangqi Studio v1.0.0 Windows x64 installer](https://github.com/Qiuizi/CEL/releases/download/v1.0.0/xiangqistudio_1.0.0_x64-setup.exe) from GitHub Releases.
2. Run the installer and follow the setup steps.
3. Launch Xiangqi Studio from the installed shortcut.

## First Run

1. Choose **人机对战** (Human vs. AI) on the home screen to start a game against Pikafish.
2. Choose **残局研究** (Endgame Study) to set up a position or load one with FEN.
3. In **对战模式**, open **AI 分析** and select **开始分析** to analyze the current board position.

## Architecture

- **Frontend:** Vue 3 + TypeScript
- **Desktop:** Tauri 2
- **Backend:** Rust
- **Browser engines:** Stockfish 19 Lite (WASM) for international chess, plus built-in Chinese chess, Gomoku and Go analysis or opponents.
- **Desktop engines:** Pikafish for Chinese chess, with optional integrations for separately obtained Stockfish, Rapfi and KataGo. See [engine setup](docs/engine-setup.md).

## Development

Requirements: Node.js 24, pnpm 11, and the Rust toolchain and platform dependencies required by Tauri 2.

```bash
git clone https://github.com/Qiuizi/CEL.git
cd CEL
pnpm install --frozen-lockfile
pnpm dev
# Full test suite (Windows is required for Pikafish process tests)
pnpm test
pnpm build
```

To run the desktop application in development mode or build a desktop release:

```bash
pnpm tauri dev
pnpm tauri build
```

## 官网发布

Pages 使用 `main` 分支的 `/docs`。官网入口为 `docs/index.html`，棋馆为从同一源码构建的 `docs/play/`。
更新游戏前端后，执行 `pnpm build && pnpm exec vite build --base=./ --outDir docs/play --emptyOutDir`，将新版 `docs/play/` 随源码提交。此配置只影响 Pages 的网页产物，不改变桌面构建。

## License

CEL is distributed under the [GNU General Public License v3.0](LICENSE).
Pikafish is a separate project. Its source code and neural network weights are subject to their respective upstream licenses and notices; see the license materials included under [`src-tauri/resources/licenses/`](src-tauri/resources/licenses/) and the [Pikafish project](https://github.com/official-pikafish/Pikafish). CEL does not claim ownership of Pikafish or its weights.
